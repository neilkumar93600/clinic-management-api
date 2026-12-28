import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, createUser, origin, PASSWORD, pool } from './helpers.js';

const uniqueEmail = () => `${crypto.randomUUID()}@example.com`;

// --- Register ---

test('registers a patient', async () => {
  const email = uniqueEmail();
  const response = await api('POST', '/auth/register', {
    body: { name: 'Asha Rao', email, password: PASSWORD, role: 'PATIENT' },
  });

  assert.equal(response.status, 201);
  assert.ok(response.body.data.id);
  assert.equal(response.body.data.email, email);
  assert.equal(response.body.data.role, 'PATIENT');
});

test('registers a doctor with a specialization', async () => {
  const response = await api('POST', '/auth/register', {
    body: { name: 'Dr. Mehta', email: uniqueEmail(), password: PASSWORD, role: 'DOCTOR', specialization: 'Dermatology' },
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.role, 'DOCTOR');
  assert.equal(response.body.data.specialization, 'Dermatology');
});

test('rejects a doctor without a specialization', async () => {
  const response = await api('POST', '/auth/register', {
    body: { name: 'Dr. Mehta', email: uniqueEmail(), password: PASSWORD, role: 'DOCTOR' },
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.details[0].field, 'specialization');
});

test('rejects an unknown role', async () => {
  const response = await api('POST', '/auth/register', {
    body: { name: 'Asha Rao', email: uniqueEmail(), password: PASSWORD, role: 'ADMIN' },
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.details[0].field, 'role');
});

test('an invalid email and a short password are both listed in the error details', async () => {
  const response = await api('POST', '/auth/register', {
    body: { name: 'Asha Rao', email: 'not-an-email', password: 'short', role: 'PATIENT' },
  });

  assert.equal(response.status, 400);
  const fields = response.body.error.details.map((detail) => detail.field);
  assert.deepEqual(fields.sort(), ['email', 'password']);
});

test('rejects a name with a line break or another control character', async () => {
  for (const name of ['Asha\n\nYour account is locked', 'Asha\r\nRao', 'Asha\u2028Rao', 'Asha\0Rao']) {
    const response = await api('POST', '/auth/register', {
      body: { name, email: uniqueEmail(), password: PASSWORD, role: 'PATIENT' },
    });

    assert.equal(response.status, 400, JSON.stringify(name));
    assert.deepEqual(response.body.error.details, [
      { field: 'name', message: 'Must not contain line breaks or other control characters' },
    ]);
  }
});

test('accepts names in any language, with apostrophes and hyphens', async () => {
  for (const name of ["Siobhán O'Connor-Smith", '王小明', 'علی\u200cرضا', 'प्रिया शर्मा']) {
    const response = await api('POST', '/auth/register', {
      body: { name, email: uniqueEmail(), password: PASSWORD, role: 'PATIENT' },
    });

    assert.equal(response.status, 201, name);
    assert.equal(response.body.data.name, name);
  }
});

test('rejects an email that is already registered', async () => {
  const { email } = await createUser('PATIENT');
  const response = await api('POST', '/auth/register', {
    body: { name: 'Asha Rao', email, password: PASSWORD, role: 'PATIENT' },
  });

  assert.equal(response.status, 409);
});

test('rejects a registered email written in a different letter case', async () => {
  const { email } = await createUser('PATIENT');
  const response = await api('POST', '/auth/register', {
    body: { name: 'Asha Rao', email: email.toUpperCase(), password: PASSWORD, role: 'PATIENT' },
  });

  assert.equal(response.status, 409);
});

test('never returns the password or its hash', async () => {
  const email = uniqueEmail();
  const registered = await api('POST', '/auth/register', {
    body: { name: 'Asha Rao', email, password: PASSWORD, role: 'PATIENT' },
  });
  const loggedIn = await api('POST', '/auth/login', { body: { email, password: PASSWORD } });

  assert.equal(registered.status, 201);
  assert.equal(loggedIn.status, 200);
  // Bcrypt hashes start with $2
  assert.doesNotMatch(JSON.stringify([registered.body, loggedIn.body]), /password|\$2/i);
});

// --- Login ---

test('login returns a token that works on a protected route', async () => {
  const user = await createUser('PATIENT');
  const login = await api('POST', '/auth/login', { body: { email: user.email, password: PASSWORD } });
  assert.equal(login.status, 200);

  const profile = await api('GET', '/patients/me', { token: login.body.data.token });
  assert.equal(profile.status, 200);
  assert.equal(profile.body.data.id, user.id);
});

test('a wrong password and an unknown email get the same 401', async () => {
  const { email } = await createUser('PATIENT');
  const wrongPassword = await api('POST', '/auth/login', { body: { email, password: 'WrongPassword1!' } });
  const unknownEmail = await api('POST', '/auth/login', { body: { email: uniqueEmail(), password: PASSWORD } });

  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.deepEqual(wrongPassword.body, unknownEmail.body); // does not reveal which emails exist
});

// --- Token checks ---

test('rejects a request without a token', async () => {
  const response = await api('GET', '/patients/me');
  assert.equal(response.status, 401);
});

test('rejects a malformed Authorization header', async () => {
  const { token } = await createUser('PATIENT');

  for (const Authorization of ['Bearer', 'Bearer not-a-jwt', `Basic ${token}`]) {
    const response = await api('GET', '/patients/me', { headers: { Authorization } });
    assert.equal(response.status, 401, Authorization);
  }
});

test('rejects a token whose role was changed', async () => {
  const { token } = await createUser('PATIENT');
  const [header, payload, signature] = token.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url'));
  const forged = Buffer.from(JSON.stringify({ ...claims, role: 'DOCTOR' })).toString('base64url');

  const response = await api('GET', '/doctors', { token: `${header}.${forged}.${signature}` });
  assert.equal(response.status, 401);
});

test('rejects an unsigned token (alg=none)', async () => {
  const { token } = await createUser('PATIENT');
  const payload = token.split('.')[1];
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');

  const response = await api('GET', '/patients/me', { token: `${header}.${payload}.` });
  assert.equal(response.status, 401);
});

test('rejects an expired token', async (t) => {
  const { token } = await createUser('PATIENT');
  // Tokens last 1 hour in tests. The app runs in this process, so moving the clock affects it too.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * 60 * 60 * 1000 });

  const response = await api('GET', '/patients/me', { token });
  assert.equal(response.status, 401);
});

// --- Bad requests ---

test('a malformed JSON body gets a 400', async () => {
  const response = await fetch(`${origin}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{ "email": ',
  });
  assert.equal(response.status, 400);
});

test('an unknown route gets a 404', async () => {
  const { token } = await createUser('PATIENT');
  const response = await api('GET', '/no-such-route', { token });
  assert.equal(response.status, 404);
});

// --- Health check ---

test('the health check answers 503 when the database is down', async (t) => {
  assert.equal((await fetch(`${origin}/health`)).status, 200);

  t.mock.method(console, 'error', () => {}); // the failure is logged, keep it out of the test output
  t.mock.method(pool, 'query', async () => {
    throw Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' });
  });
  const response = await fetch(`${origin}/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'unavailable' });
});
