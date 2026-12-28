import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, createAppointment, createUser, nextWeek, PASSWORD } from './helpers.js';

// --- Own profile ---

test('a patient can view their own profile', async () => {
  const patient = await createUser('PATIENT');
  const response = await api('GET', '/patients/me', { token: patient.token });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, {
    id: patient.id,
    name: patient.name,
    email: patient.email,
    dateOfBirth: null,
    bloodGroup: null,
    allergies: null,
  });
});

test('an update changes only the fields that were sent', async () => {
  const { token } = await createUser('PATIENT');
  await api('PATCH', '/patients/me', {
    token,
    body: { dateOfBirth: '1990-05-20', bloodGroup: 'O+', allergies: 'Penicillin' },
  });
  const update = await api('PATCH', '/patients/me', { token, body: { bloodGroup: 'A-' } });
  assert.equal(update.status, 200);

  const { body } = await api('GET', '/patients/me', { token });
  assert.equal(body.data.bloodGroup, 'A-');
  assert.equal(body.data.dateOfBirth, '1990-05-20');
  assert.equal(body.data.allergies, 'Penicillin');
});

test('null clears a field', async () => {
  const { token } = await createUser('PATIENT');
  const saved = await api('PATCH', '/patients/me', { token, body: { allergies: 'Penicillin' } });
  assert.equal(saved.body.data.allergies, 'Penicillin');

  const cleared = await api('PATCH', '/patients/me', { token, body: { allergies: null } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.data.allergies, null);
});

test('rejects an invalid blood group', async () => {
  const { token } = await createUser('PATIENT');
  const response = await api('PATCH', '/patients/me', { token, body: { bloodGroup: 'C+' } });
  assert.equal(response.status, 400);
});

test('rejects a birth date in the future', async () => {
  const { token } = await createUser('PATIENT');
  const dateOfBirth = nextWeek().slice(0, 10); // YYYY-MM-DD
  const response = await api('PATCH', '/patients/me', { token, body: { dateOfBirth } });
  assert.equal(response.status, 400);
});

test('rejects an empty update', async () => {
  const { token } = await createUser('PATIENT');
  const response = await api('PATCH', '/patients/me', { token, body: {} });
  assert.equal(response.status, 400);
});

test('a patient cannot change their role or update another patient by sending an id', async () => {
  const patient = await createUser('PATIENT');
  const other = await createUser('PATIENT');
  await api('PATCH', '/patients/me', {
    token: patient.token,
    body: { id: other.id, role: 'DOCTOR', allergies: 'Dust' },
  });

  const login = await api('POST', '/auth/login', { body: { email: patient.email, password: PASSWORD } });
  assert.equal(login.body.data.user.id, patient.id);
  assert.equal(login.body.data.user.role, 'PATIENT');

  const otherProfile = await api('GET', '/patients/me', { token: other.token });
  assert.equal(otherProfile.body.data.allergies, null);
});

test('a doctor cannot use /patients/me', async () => {
  const { token } = await createUser('DOCTOR');
  const view = await api('GET', '/patients/me', { token });
  const update = await api('PATCH', '/patients/me', { token, body: { allergies: 'Dust' } });

  assert.equal(view.status, 403);
  assert.equal(update.status, 403);
});

// --- A doctor viewing a patient ---

test('a doctor without an appointment cannot view a patient', async () => {
  const patient = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR');

  const response = await api('GET', `/patients/${patient.id}`, { token: doctor.token });
  assert.equal(response.status, 403);
});

for (const status of ['REQUESTED', 'REJECTED']) {
  test(`a doctor cannot view the patient when the appointment is ${status}`, async () => {
    const patient = await createUser('PATIENT');
    const doctor = await createUser('DOCTOR');
    const appointment = await createAppointment(patient, doctor, status);
    assert.equal(appointment.status, status);

    const response = await api('GET', `/patients/${patient.id}`, { token: doctor.token });
    assert.equal(response.status, 403);
  });
}

for (const status of ['ACCEPTED', 'COMPLETED']) {
  test(`a doctor can view the patient when the appointment is ${status}`, async () => {
    const patient = await createUser('PATIENT');
    const doctor = await createUser('DOCTOR');
    await api('PATCH', '/patients/me', { token: patient.token, body: { allergies: 'Penicillin' } });
    const appointment = await createAppointment(patient, doctor, status);
    assert.equal(appointment.status, status);

    const response = await api('GET', `/patients/${patient.id}`, { token: doctor.token });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.id, patient.id);
    assert.equal(response.body.data.allergies, 'Penicillin');
  });
}

test("a doctor cannot view another doctor's patient", async () => {
  const patient = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR');
  const otherDoctor = await createUser('DOCTOR');
  await createAppointment(patient, doctor, 'ACCEPTED');

  const response = await api('GET', `/patients/${patient.id}`, { token: otherDoctor.token });
  assert.equal(response.status, 403);
});

test('patients cannot use /patients/:id, not even for themselves', async () => {
  const patient = await createUser('PATIENT');
  const otherPatient = await createUser('PATIENT');

  const other = await api('GET', `/patients/${patient.id}`, { token: otherPatient.token });
  const self = await api('GET', `/patients/${patient.id}`, { token: patient.token });

  assert.equal(other.status, 403);
  assert.equal(self.status, 403); // they have /patients/me
});

// --- Doctor search ---
// Each test uses a random specialization, so doctors from other tests never show up in the results.

test('doctor search matches part of the specialization in any letter case', async () => {
  const unique = crypto.randomUUID();
  const { token } = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR', { specialization: `${unique}-Cardiology` });
  await createUser('DOCTOR', { specialization: `${unique}-Dermatology` });

  const response = await api('GET', `/doctors?specialization=${unique}-CARDIO`, { token });
  assert.equal(response.status, 200);
  assert.deepEqual(
    response.body.data.map((found) => found.id),
    [doctor.id],
  );
});

test('doctor search treats % as a normal character', async () => {
  const unique = crypto.randomUUID();
  const { token } = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR', { specialization: `${unique}-100%-Care` });
  await createUser('DOCTOR', { specialization: `${unique}-100-Care` });

  // %25 is an encoded %
  const response = await api('GET', `/doctors?specialization=${unique}-100%25`, { token });
  assert.deepEqual(
    response.body.data.map((found) => found.id),
    [doctor.id],
  );
});

test('doctor search returns every doctor once across pages', async () => {
  const specialization = crypto.randomUUID();
  const { token } = await createUser('PATIENT');
  for (let i = 0; i < 3; i++) await createUser('DOCTOR', { specialization });

  const first = await api('GET', `/doctors?specialization=${specialization}&limit=2&page=1`, { token });
  const second = await api('GET', `/doctors?specialization=${specialization}&limit=2&page=2`, { token });

  assert.equal(first.body.data.length, 2);
  assert.equal(second.body.data.length, 1);
  const ids = [...first.body.data, ...second.body.data].map((doctor) => doctor.id);
  assert.equal(new Set(ids).size, 3);
});

test('doctor search requires login', async () => {
  const response = await api('GET', '/doctors');
  assert.equal(response.status, 401);
});

test('doctor search does not expose emails', async () => {
  const specialization = crypto.randomUUID();
  const { token } = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR', { specialization });

  const response = await api('GET', `/doctors?specialization=${specialization}`, { token });
  assert.equal(response.body.data.length, 1);
  assert.ok(!JSON.stringify(response.body).includes(doctor.email));
});
