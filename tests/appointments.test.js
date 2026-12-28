import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, createAppointment, createUser, nextWeek, sendMail } from './helpers.js';

const patient = await createUser('PATIENT'); // may request 30 appointments in this file, see writeLimiter
const doctor = await createUser('DOCTOR');
const otherDoctor = await createUser('DOCTOR');

const setStatus = (user, id, status) =>
  api('PATCH', `/appointments/${id}/status`, { token: user.token, body: { status } });

// The API calls sendMail before it sends the response, so after `await api(...)` every email is already here.
const sentEmails = () => sendMail.mock.calls.map((call) => call.arguments[0]);

// ---------- Creating ----------

test('a patient requests an appointment', async () => {
  const response = await api('POST', '/appointments', {
    token: patient.token,
    body: { doctorId: doctor.id, date: nextWeek(), reason: 'Chest pain' },
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.status, 'REQUESTED');
  assert.equal(response.body.data.reason, 'Chest pain');
  assert.equal(response.body.data.patient.id, patient.id);
  assert.equal(response.body.data.doctor.id, doctor.id);
});

test('a doctor cannot request an appointment', async () => {
  const response = await api('POST', '/appointments', {
    token: doctor.token,
    body: { doctorId: otherDoctor.id, date: nextWeek(), reason: 'Chest pain' },
  });

  assert.equal(response.status, 403);
});

test('requesting an unknown doctor returns 404', async () => {
  const response = await api('POST', '/appointments', {
    token: patient.token,
    body: { doctorId: 999999999, date: nextWeek(), reason: 'Chest pain' },
  });

  assert.equal(response.status, 404);
});

const invalidFields = {
  'a past date': { date: '2020-01-15T10:30:00Z' },
  'a date without a time zone': { date: '2099-01-15T10:30:00' },
  'a missing reason': { reason: undefined },
};

for (const [name, invalid] of Object.entries(invalidFields)) {
  test(`${name} returns 400`, async () => {
    const response = await api('POST', '/appointments', {
      token: patient.token,
      body: { doctorId: doctor.id, date: nextWeek(), reason: 'Chest pain', ...invalid },
    });

    assert.equal(response.status, 400);
  });
}

test('a wrong date format is explained with both allowed formats', async () => {
  const response = await api('POST', '/appointments', {
    token: (await createUser('PATIENT')).token,
    body: { doctorId: doctor.id, date: '2099-01-15T10:30:00', reason: 'Chest pain' },
  });

  assert.deepEqual(response.body.error.details, [
    { field: 'date', message: 'Use a date (2099-01-15) or a date and time with a time zone (2099-01-15T10:30:00Z)' },
  ]);
});

const savedDates = {
  'a date alone is saved as 00:00 UTC': ['2099-01-15', '2099-01-15T00:00:00.000Z'],
  'fractions of a second are dropped, not rounded up': ['2099-01-15T10:30:00.600Z', '2099-01-15T10:30:00.000Z'],
};

for (const [name, [sent, saved]] of Object.entries(savedDates)) {
  test(name, async () => {
    const response = await api('POST', '/appointments', {
      token: (await createUser('PATIENT')).token,
      body: { doctorId: doctor.id, date: sent, reason: 'Chest pain' },
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.data.date, saved);
  });
}

test('a patient can send 30 requests per 15 minutes, other patients are not affected', async () => {
  const [busyPatient, newPatient] = [await createUser('PATIENT'), await createUser('PATIENT')];
  // An empty body is refused with 400 but still counts, so the test creates no appointments.
  const request = async (user) => (await api('POST', '/appointments', { token: user.token, body: {} })).status;

  for (let count = 1; count <= 30; count++) assert.equal(await request(busyPatient), 400);

  assert.equal(await request(busyPatient), 429);
  assert.equal(await request(newPatient), 400);
});

// ---------- Listing ----------

test('patients and doctors list only their own appointments', async () => {
  const [patientA, patientB] = [await createUser('PATIENT'), await createUser('PATIENT')];
  const [doctorA, doctorB] = [await createUser('DOCTOR'), await createUser('DOCTOR')];
  const appointmentA = await createAppointment(patientA, doctorA);
  const appointmentB = await createAppointment(patientB, doctorB);

  const listIds = async (user) =>
    (await api('GET', '/appointments', { token: user.token })).body.data.map((appointment) => appointment.id);

  assert.deepEqual(await listIds(patientA), [appointmentA.id]);
  assert.deepEqual(await listIds(doctorA), [appointmentA.id]);
  assert.deepEqual(await listIds(patientB), [appointmentB.id]);
  assert.deepEqual(await listIds(doctorB), [appointmentB.id]);
});

test('the list can be filtered by status', async () => {
  const newPatient = await createUser('PATIENT');
  await createAppointment(newPatient, doctor, 'REQUESTED');
  const accepted = await createAppointment(newPatient, doctor, 'ACCEPTED');

  const response = await api('GET', '/appointments?status=ACCEPTED', { token: newPatient.token });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.map((appointment) => appointment.id), [accepted.id]);
});

test('the date is saved and returned as the same moment in UTC', async () => {
  const newPatient = await createUser('PATIENT');
  const created = await api('POST', '/appointments', {
    token: newPatient.token,
    body: { doctorId: doctor.id, date: '2099-01-15T10:30:00+05:30', reason: 'Chest pain' },
  });
  const list = await api('GET', '/appointments', { token: newPatient.token });

  assert.equal(created.body.data.date, '2099-01-15T05:00:00.000Z');
  assert.equal(list.body.data[0].date, '2099-01-15T05:00:00.000Z');
});

// ---------- Changing status ----------

test('the assigned doctor accepts a request', async () => {
  const { id } = await createAppointment(patient, doctor);

  const response = await setStatus(doctor, id, 'ACCEPTED');

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'ACCEPTED');
});

test('the assigned doctor rejects a request', async () => {
  const { id } = await createAppointment(patient, doctor);

  const response = await setStatus(doctor, id, 'REJECTED');

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'REJECTED');
});

test('a patient cannot change the status', async () => {
  const { id } = await createAppointment(patient, doctor);

  assert.equal((await setStatus(patient, id, 'ACCEPTED')).status, 403);
});

test('another doctor cannot change the status', async () => {
  const newPatient = await createUser('PATIENT');
  const { id } = await createAppointment(newPatient, doctor);

  const response = await setStatus(otherDoctor, id, 'ACCEPTED');
  const list = await api('GET', '/appointments', { token: newPatient.token });

  assert.equal(response.status, 404);
  assert.equal(list.body.data[0].status, 'REQUESTED');
});

const illegalMoves = [
  ['REQUESTED', 'COMPLETED'],
  ['ACCEPTED', 'ACCEPTED'],
  ['ACCEPTED', 'REJECTED'],
  ['REJECTED', 'ACCEPTED'],
  ['REJECTED', 'REJECTED'],
  ['REJECTED', 'COMPLETED'],
  ['COMPLETED', 'ACCEPTED'],
  ['COMPLETED', 'REJECTED'],
  ['COMPLETED', 'COMPLETED'],
];

for (const [from, to] of illegalMoves) {
  test(`${from} to ${to} returns 409`, async () => {
    const appointment = await createAppointment(patient, doctor, from);
    assert.equal(appointment.status, from);

    assert.equal((await setStatus(doctor, appointment.id, to)).status, 409);
  });
}

test('an appointment without a note cannot be completed', async () => {
  const { id } = await createAppointment(patient, doctor, 'ACCEPTED');

  assert.equal((await setStatus(doctor, id, 'COMPLETED')).status, 409);
});

test('an appointment with a note can be completed', async () => {
  const { id } = await createAppointment(patient, doctor, 'ACCEPTED');
  await api('POST', `/appointments/${id}/notes`, { token: doctor.token, body: { note: 'All good' } });

  const response = await setStatus(doctor, id, 'COMPLETED');

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'COMPLETED');
});

test('accepting and rejecting at the same moment: only one succeeds', async () => {
  const newPatient = await createUser('PATIENT');
  // Several rounds, because the first one is slowed down by opening a second database connection.
  for (let round = 1; round <= 5; round++) {
    const { id } = await createAppointment(newPatient, doctor);

    const responses = await Promise.all([setStatus(doctor, id, 'ACCEPTED'), setStatus(doctor, id, 'REJECTED')]);

    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  }
});

// ---------- Emails ----------

test('a new request emails the doctor', async () => {
  sendMail.mock.resetCalls();
  await createAppointment(patient, doctor);

  assert.equal(sentEmails().length, 1);
  assert.equal(sentEmails()[0].to, doctor.email);
});

test('accepting emails the patient', async () => {
  const { id } = await createAppointment(patient, doctor);
  sendMail.mock.resetCalls();
  await setStatus(doctor, id, 'ACCEPTED');

  assert.equal(sentEmails().length, 1);
  assert.equal(sentEmails()[0].to, patient.email);
  assert.match(sentEmails()[0].subject, /accepted/i);
});

test('rejecting emails the patient', async () => {
  const { id } = await createAppointment(patient, doctor);
  sendMail.mock.resetCalls();
  await setStatus(doctor, id, 'REJECTED');

  assert.equal(sentEmails().length, 1);
  assert.equal(sentEmails()[0].to, patient.email);
  assert.match(sentEmails()[0].subject, /rejected/i);
});

test('completing sends no email', async () => {
  const { id } = await createAppointment(patient, doctor, 'ACCEPTED');
  await api('POST', `/appointments/${id}/notes`, { token: doctor.token, body: { note: 'All good' } });
  sendMail.mock.resetCalls();
  const response = await setStatus(doctor, id, 'COMPLETED');

  assert.equal(response.status, 200);
  assert.equal(sentEmails().length, 0);
});

test('emails never contain the reason for the visit', async () => {
  sendMail.mock.resetCalls();
  await createAppointment(patient, doctor, 'ACCEPTED');
  await createAppointment(patient, doctor, 'REJECTED');

  assert.equal(sentEmails().length, 4); // two requests, one acceptance, one rejection
  for (const email of sentEmails()) assert.doesNotMatch(JSON.stringify(email), /chest pain/i);
});

test('a failed email does not undo the status change', async () => {
  const newPatient = await createUser('PATIENT');
  const { id } = await createAppointment(newPatient, doctor);
  sendMail.mock.resetCalls();
  sendMail.mock.mockImplementationOnce(async () => {
    throw new Error('Mail server is down');
  });

  const response = await setStatus(doctor, id, 'ACCEPTED');
  const list = await api('GET', '/appointments', { token: newPatient.token });

  assert.equal(sentEmails().length, 1); // the failing email was really attempted
  assert.equal(response.status, 200);
  assert.equal(list.body.data[0].status, 'ACCEPTED');
});
