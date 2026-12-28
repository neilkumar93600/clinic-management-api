// Starts the real app on a free port, against a separate test database.
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, mock } from 'node:test';
import mysql from 'mysql2/promise';

const databaseUrl = process.env.TEST_DATABASE_URL ?? 'mysql://root:root@localhost:3307/clinic_test?allowPublicKeyRetrieval=true';

// Set before the app is imported. These win over a local .env file.
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: databaseUrl,
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
  JWT_EXPIRES_IN: '1h',
  SMTP_URL: 'smtp://localhost:1',
  MAIL_FROM: 'Clinic <no-reply@clinic.example>',
  STORAGE_DIR: await mkdtemp(path.join(tmpdir(), 'clinic-reports-')),
  AUTH_RATE_LIMIT: '1000',
  TRUST_PROXY: '0',
});

const server = new URL(databaseUrl);
const database = server.pathname.slice(1);
server.pathname = '/';
const admin = await mysql.createConnection(server.href);
await admin.query('CREATE DATABASE IF NOT EXISTS ??', [database]);
await admin.end();
await import('../database/migrate.js');

const { app } = await import('../src/app.js');
export const { pool } = await import('../src/config/db.js');
export const { env } = await import('../src/config/env.js');
const { transport } = await import('../src/modules/notifications/notifications.service.js');

/** Replaces real email sending. Read sent emails from sendMail.mock.calls[n].arguments[0]. */
export const sendMail = mock.method(transport, 'sendMail', async () => {});

const listener = app.listen(0);
await new Promise((resolve) => listener.once('listening', resolve));
export const origin = `http://localhost:${listener.address().port}`;

after(async () => {
  listener.close();
  listener.closeAllConnections();
  await pool.end();
  await rm(env.STORAGE_DIR, { recursive: true, force: true }); // the temporary folder created above
});

/** Calls the API. `body` may be a plain object (sent as JSON) or FormData. Returns { status, body, headers }. */
export async function api(method, url, { token, body, headers = {} } = {}) {
  const isForm = body instanceof FormData;
  const response = await fetch(`${origin}/api/v1${url}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && !isForm && { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: isForm || body === undefined ? body : JSON.stringify(body),
  });
  const isJson = response.headers.get('content-type')?.includes('application/json');
  return {
    status: response.status,
    headers: response.headers,
    body: isJson ? await response.json() : Buffer.from(await response.arrayBuffer()),
  };
}

export const PASSWORD = 'Password123!';

/** Registers and logs in a new user with a unique email. Returns { id, name, email, role, token }. */
export async function createUser(role, overrides = {}) {
  const account = {
    name: role === 'DOCTOR' ? 'Dr. Test' : 'Pat Test',
    email: `${randomUUID()}@example.com`,
    password: PASSWORD,
    role,
    ...(role === 'DOCTOR' && { specialization: 'Cardiology' }),
    ...overrides,
  };
  const registered = await api('POST', '/auth/register', { body: account });
  const loggedIn = await api('POST', '/auth/login', { body: { email: account.email, password: account.password } });
  return { ...registered.body.data, token: loggedIn.body.data.token };
}

export const nextWeek = () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

/** Creates an appointment through the API and moves it to `status`. Returns the appointment. */
export async function createAppointment(patient, doctor, status = 'REQUESTED') {
  const created = await api('POST', '/appointments', {
    token: patient.token,
    body: { doctorId: doctor.id, date: nextWeek(), reason: 'Chest pain' },
  });
  const { id } = created.body.data;
  const moveTo = async (next) =>
    (await api('PATCH', `/appointments/${id}/status`, { token: doctor.token, body: { status: next } })).body.data;

  if (status === 'REQUESTED') return created.body.data;
  if (status === 'REJECTED') return moveTo('REJECTED');
  const accepted = await moveTo('ACCEPTED');
  if (status === 'ACCEPTED') return accepted;
  await api('POST', `/appointments/${id}/notes`, { token: doctor.token, body: { note: 'All good' } });
  return moveTo('COMPLETED');
}
