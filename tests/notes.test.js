import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, createAppointment, createUser } from './helpers.js';

const patient = await createUser('PATIENT');
const doctor = await createUser('DOCTOR');
const otherPatient = await createUser('PATIENT');
const otherDoctor = await createUser('DOCTOR'); // has no appointment with the patient

// One accepted appointment with one note, used by the reading tests.
const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
await addNote(doctor, appointment.id, 'Take rest for two days');

function addNote(user, appointmentId, note) {
  return api('POST', `/appointments/${appointmentId}/notes`, { token: user.token, body: { note } });
}

function readNotes(user, appointmentId) {
  return api('GET', `/appointments/${appointmentId}/notes`, { token: user.token });
}

// ---------- Adding ----------

test('the assigned doctor adds a note to an accepted appointment', async () => {
  const { id } = await createAppointment(patient, doctor, 'ACCEPTED');

  const response = await addNote(doctor, id, 'Drink more water');

  assert.equal(response.status, 201);
  assert.equal(response.body.data.note, 'Drink more water');
  assert.equal(response.body.data.appointmentId, id);
});

for (const status of ['REQUESTED', 'REJECTED']) {
  test(`a note cannot be added to a ${status} appointment`, async () => {
    const { id } = await createAppointment(patient, doctor, status);

    assert.equal((await addNote(doctor, id, 'Drink more water')).status, 409);
  });
}

test('another doctor cannot add a note', async () => {
  assert.equal((await addNote(otherDoctor, appointment.id, 'Drink more water')).status, 404);
});

test('a patient cannot add a note', async () => {
  assert.equal((await addNote(patient, appointment.id, 'Drink more water')).status, 403);
});

test('an empty note returns 400', async () => {
  assert.equal((await addNote(doctor, appointment.id, '')).status, 400);
  assert.equal((await addNote(doctor, appointment.id, '   ')).status, 400);
});

// ---------- Reading ----------

test('the patient reads the notes of their appointment', async () => {
  const response = await readNotes(patient, appointment.id);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.map((note) => note.note), ['Take rest for two days']);
});

test('another patient cannot read the notes', async () => {
  assert.equal((await readNotes(otherPatient, appointment.id)).status, 404);
});

test('a second doctor with an accepted appointment with the patient reads the notes', async () => {
  const secondDoctor = await createUser('DOCTOR');
  await createAppointment(patient, secondDoctor, 'ACCEPTED');

  const response = await readNotes(secondDoctor, appointment.id);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.map((note) => note.note), ['Take rest for two days']);
});

test('a doctor without an appointment with the patient cannot read the notes', async () => {
  assert.equal((await readNotes(otherDoctor, appointment.id)).status, 404);
});

test('a doctor whose appointment is not accepted yet cannot read the notes', async () => {
  const waitingDoctor = await createUser('DOCTOR');
  await createAppointment(patient, waitingDoctor, 'REQUESTED');

  assert.equal((await readNotes(waitingDoctor, appointment.id)).status, 404);
});

// ---------- Notes are permanent ----------

for (const method of ['PATCH', 'PUT', 'DELETE']) {
  test(`${method} on a note does not exist`, async () => {
    const [note] = (await readNotes(patient, appointment.id)).body.data;
    const url = `/appointments/${appointment.id}/notes/${note.id}`;

    assert.equal((await api(method, url, { token: patient.token, body: { note: 'Changed' } })).status, 404);
    assert.equal((await api(method, url, { token: doctor.token, body: { note: 'Changed' } })).status, 404);
  });
}
