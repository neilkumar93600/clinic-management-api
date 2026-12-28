import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { api, createAppointment, createUser, env, origin, pool } from './helpers.js';

const FIVE_MB = 5 * 1024 * 1024;

// Small files that start with the real first bytes of each type.
const PDF = Buffer.from('%PDF-1.4 test report');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const patient = await createUser('PATIENT');
const otherPatient = await createUser('PATIENT');
const uploader = await createUser('PATIENT'); // separate, because each user may upload only 30 times
const acceptedDoctor = await createUser('DOCTOR');
const requestedDoctor = await createUser('DOCTOR');
await createAppointment(patient, acceptedDoctor, 'ACCEPTED');
await createAppointment(patient, requestedDoctor, 'REQUESTED'); // not accepted, so no access

/** Uploads a valid PDF unless told otherwise. `title: null` sends no title. */
function upload(user, { title = 'Blood test', name = 'report.pdf', type = 'application/pdf', content = PDF } = {}) {
  const form = new FormData();
  if (title !== null) form.append('title', title);
  form.append('file', new Blob([content], { type }), name);
  return api('POST', '/reports', { token: user.token, body: form });
}

// ---------- Upload ----------

const acceptedFiles = [
  { name: 'report.pdf', type: 'application/pdf', content: PDF },
  { name: 'scan.jpg', type: 'image/jpeg', content: JPG },
  { name: 'scan.jpeg', type: 'image/jpeg', content: JPG },
  { name: 'scan.png', type: 'image/png', content: PNG },
  { name: 'REPORT.PDF', type: 'application/pdf', content: PDF },
];
for (const file of acceptedFiles) {
  test(`a patient can upload ${file.name}`, async () => {
    const { status, body } = await upload(uploader, file);

    assert.equal(status, 201);
    assert.equal(body.data.title, 'Blood test');
    assert.equal(body.data.fileName, file.name);
  });
}

test('a title is required', async () => {
  assert.equal((await upload(uploader, { title: null })).status, 400);
  assert.equal((await upload(uploader, { title: '   ' })).status, 400);
});

test('a file is required', async () => {
  const form = new FormData();
  form.append('title', 'Blood test');

  assert.equal((await api('POST', '/reports', { token: uploader.token, body: form })).status, 400);
});

test('two files in one request are refused', async () => {
  const form = new FormData();
  form.append('title', 'Blood test');
  form.append('file', new Blob([PDF], { type: 'application/pdf' }), 'one.pdf');
  form.append('file', new Blob([PDF], { type: 'application/pdf' }), 'two.pdf');

  assert.equal((await api('POST', '/reports', { token: uploader.token, body: form })).status, 400);
});

const refusedFiles = {
  'a wrong extension': { name: 'report.exe' },
  'a wrong MIME type': { type: 'text/html' },
  'an extension and MIME type that disagree': { name: 'report.png' },
  'HTML content named .pdf': { content: '<script>alert(1)</script>' },
  'PDF content named .png': { name: 'scan.png', type: 'image/png', content: PDF },
};
for (const [reason, file] of Object.entries(refusedFiles)) {
  test(`${reason} is refused with 415`, async () => {
    assert.equal((await upload(uploader, file)).status, 415);
  });
}

test('a file of exactly 5 MB is accepted', async () => {
  const content = Buffer.concat([PDF, Buffer.alloc(FIVE_MB - PDF.length)]);
  const { status, body } = await upload(uploader, { content });

  assert.equal(status, 201);
  assert.equal(body.data.sizeBytes, FIVE_MB);
});

test('a file one byte over 5 MB is refused with 413', async () => {
  const content = Buffer.concat([PDF, Buffer.alloc(FIVE_MB - PDF.length + 1)]);

  assert.equal((await upload(uploader, { content })).status, 413);
});

test('a doctor cannot upload a report', async () => {
  assert.equal((await upload(acceptedDoctor)).status, 403);
});

test('a rejected upload leaves no file and no row', async () => {
  const newPatient = await createUser('PATIENT');
  const filesBefore = await readdir(env.STORAGE_DIR);

  await upload(newPatient, { title: null });
  await upload(newPatient, { content: 'not a pdf' });
  await upload(newPatient, { content: Buffer.concat([PDF, Buffer.alloc(FIVE_MB)]) });

  const [rows] = await pool.query('SELECT id FROM medical_reports WHERE patient_id = ?', [newPatient.id]);
  assert.deepEqual(rows, []);
  assert.deepEqual(await readdir(env.STORAGE_DIR), filesBefore);
});

test('a file name with ../ cannot escape the storage folder', async () => {
  const filesBefore = await readdir(env.STORAGE_DIR);

  assert.equal((await upload(uploader, { name: '../../evil.pdf' })).status, 201);

  assert.equal((await readdir(env.STORAGE_DIR)).length, filesBefore.length + 1);
  assert.equal(existsSync(path.join(env.STORAGE_DIR, '../../evil.pdf')), false);
});

const filePart = (name) =>
  `--X\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/pdf\r\n\r\n${PDF}`;
const brokenBodies = {
  'without a boundary': { type: 'multipart/form-data', body: `${filePart('report.pdf')}\r\n--X--\r\n` },
  'that is cut off': { body: filePart('report.pdf') },
  'with a bad part header': { body: '--X\r\nnot a header\r\n\r\ntext\r\n--X--\r\n' },
  'with a null byte in the file name': { body: `${filePart('report\0.pdf')}\r\n--X--\r\n` },
};
for (const [reason, { type = 'multipart/form-data; boundary=X', body }] of Object.entries(brokenBodies)) {
  test(`a multipart body ${reason} is refused with 400`, async () => {
    const response = await fetch(`${origin}/api/v1/reports`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${uploader.token}`, 'Content-Type': type },
      body,
    });

    assert.equal(response.status, 400);
    assert.match((await response.json()).error.message, /not valid multipart/);
  });
}

/** Makes queries containing `text` fail. A lost connection (`fatal`) hides the answer, but MySQL still ran the query. */
function failQuery(t, text, { fatal }) {
  const { query } = pool;
  t.mock.method(console, 'error', () => {}); // the 500 is expected, so keep it out of the test output
  t.mock.method(pool, 'query', async (sql, values) => {
    const fails = sql.includes(text);
    const result = fails && !fatal ? null : await query.call(pool, sql, values);
    if (fails) throw Object.assign(new Error('Query failed'), { fatal });
    return result;
  });
}

const lostConnections = {
  'during the INSERT': 'INSERT INTO medical_reports',
  'after the INSERT': 'FROM medical_reports WHERE id',
};
for (const [moment, text] of Object.entries(lostConnections)) {
  test(`a saved report can be downloaded when the connection drops ${moment}`, async (t) => {
    const newPatient = await createUser('PATIENT');
    failQuery(t, text, { fatal: true });
    assert.equal((await upload(newPatient)).status, 500);
    t.mock.restoreAll();

    const { body } = await api('GET', '/reports', { token: newPatient.token });
    assert.equal(body.data.length, 1);
    const download = await api('GET', `/reports/${body.data[0].id}/download`, { token: newPatient.token });
    assert.equal(download.status, 200);
  });
}

test('an INSERT refused by MySQL leaves no file', async (t) => {
  const filesBefore = await readdir(env.STORAGE_DIR);
  failQuery(t, 'INSERT INTO medical_reports', { fatal: false });

  assert.equal((await upload(uploader)).status, 500);
  assert.deepEqual(await readdir(env.STORAGE_DIR), filesBefore);
});

test('a patient can send 30 uploads in 15 minutes, then gets 429', async () => {
  const newPatient = await createUser('PATIENT');
  // No body: the first 30 get 400 for the missing file, so a 429 shows the limit is checked before the upload is read.
  for (let i = 0; i < 30; i++) assert.equal((await api('POST', '/reports', { token: newPatient.token })).status, 400);

  assert.equal((await api('POST', '/reports', { token: newPatient.token })).status, 429);
  assert.equal((await upload(otherPatient)).status, 201); // counted per user
});

// ---------- List ----------

test('a patient sees only their own reports', async () => {
  const newPatient = await createUser('PATIENT');
  const own = await upload(newPatient);
  await upload(otherPatient);

  const { status, body } = await api('GET', '/reports', { token: newPatient.token });

  assert.equal(status, 200);
  assert.deepEqual(body.data, [own.body.data]);
});

test('the stored file name is never shown', async () => {
  const uploaded = await upload(patient);
  const [[row]] = await pool.query('SELECT stored_name FROM medical_reports WHERE id = ?', [uploaded.body.data.id]);

  const list = await api('GET', '/reports', { token: patient.token });

  assert.ok(!JSON.stringify(uploaded.body).includes(row.stored_name));
  assert.ok(!JSON.stringify(list.body).includes(row.stored_name));
});

test('a doctor without an accepted appointment cannot list the reports of a patient', async () => {
  const { status } = await api('GET', `/patients/${patient.id}/reports`, { token: requestedDoctor.token });

  assert.equal(status, 403);
});

test('a doctor with an accepted appointment can list the reports of the patient', async () => {
  const report = (await upload(patient)).body.data;

  const { status, body } = await api('GET', `/patients/${patient.id}/reports`, { token: acceptedDoctor.token });

  assert.equal(status, 200);
  assert.ok(body.data.some(({ id }) => id === report.id));
});

// ---------- Download ----------

test('a download returns the same bytes, type and file name', async () => {
  const report = (await upload(patient, { name: 'x-ray.png', type: 'image/png', content: PNG })).body.data;

  const { status, headers, body } = await api('GET', `/reports/${report.id}/download`, { token: patient.token });

  assert.equal(status, 200);
  assert.deepEqual(body, PNG);
  assert.equal(headers.get('content-type'), 'image/png');
  assert.match(headers.get('content-disposition'), /^attachment; filename="?x-ray\.png"?$/); // quotes are optional
});

test('a download keeps a non-English file name', async () => {
  const name = 'रिपोर्ट.pdf';
  const report = (await upload(patient, { name })).body.data;

  const { headers } = await api('GET', `/reports/${report.id}/download`, { token: patient.token });

  assert.equal(report.fileName, name);
  assert.match(headers.get('content-disposition'), /^attachment;/);
  // Headers are ASCII only, so the name is sent percent-encoded.
  assert.ok(headers.get('content-disposition').includes(`filename*=UTF-8''${encodeURIComponent(name)}`));
});

test('another patient cannot download the report', async () => {
  const report = (await upload(patient)).body.data;

  assert.equal((await api('GET', `/reports/${report.id}/download`, { token: otherPatient.token })).status, 404);
});

test('a doctor without an accepted appointment cannot download the report', async () => {
  const report = (await upload(patient)).body.data;

  assert.equal((await api('GET', `/reports/${report.id}/download`, { token: requestedDoctor.token })).status, 404);
});

test('a doctor with an accepted appointment can download the report', async () => {
  const report = (await upload(patient)).body.data;

  const { status, body } = await api('GET', `/reports/${report.id}/download`, { token: acceptedDoctor.token });

  assert.equal(status, 200);
  assert.deepEqual(body, PDF);
});

test('a file missing on disk gives 404 and does not reveal a server path', async () => {
  const report = (await upload(patient)).body.data;
  const [[row]] = await pool.query('SELECT stored_name FROM medical_reports WHERE id = ?', [report.id]);
  await rm(path.join(env.STORAGE_DIR, row.stored_name));

  const { status, body } = await api('GET', `/reports/${report.id}/download`, { token: patient.token });

  assert.equal(status, 404);
  assert.ok(body.error.message);
  // Compare folder and file names, not the full path: JSON doubles the backslashes of a Windows path.
  assert.ok(!JSON.stringify(body).includes(path.basename(env.STORAGE_DIR)));
  assert.ok(!JSON.stringify(body).includes(row.stored_name));
});

// ---------- Delete ----------

test('deleting a report removes the row and the file', async () => {
  const report = (await upload(patient)).body.data;
  const [[row]] = await pool.query('SELECT stored_name FROM medical_reports WHERE id = ?', [report.id]);
  const file = path.join(env.STORAGE_DIR, row.stored_name);
  assert.equal(existsSync(file), true);

  assert.equal((await api('DELETE', `/reports/${report.id}`, { token: patient.token })).status, 204);

  const [rows] = await pool.query('SELECT id FROM medical_reports WHERE id = ?', [report.id]);
  assert.deepEqual(rows, []);
  assert.equal(existsSync(file), false);
});

test('deleting a report twice gives 404', async () => {
  const report = (await upload(patient)).body.data;
  await api('DELETE', `/reports/${report.id}`, { token: patient.token });

  assert.equal((await api('DELETE', `/reports/${report.id}`, { token: patient.token })).status, 404);
});

test('another patient cannot delete the report', async () => {
  const report = (await upload(patient)).body.data;

  assert.equal((await api('DELETE', `/reports/${report.id}`, { token: otherPatient.token })).status, 404);
  assert.equal((await api('GET', `/reports/${report.id}/download`, { token: patient.token })).status, 200);
});

test('a doctor cannot delete the report, even with an accepted appointment', async () => {
  const report = (await upload(patient)).body.data;

  assert.equal((await api('DELETE', `/reports/${report.id}`, { token: acceptedDoctor.token })).status, 403);
  assert.equal((await api('GET', `/reports/${report.id}/download`, { token: patient.token })).status, 200);
});
