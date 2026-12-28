// Adds one demo doctor and one demo patient. Safe to run more than once.
import { pool } from '../src/config/db.js';
import { register } from '../src/modules/auth/auth.service.js';

const password = 'Password123!';
const accounts = [
  { role: 'DOCTOR', name: 'Dr. Asha Rao', email: 'doctor@clinic.example', password, specialization: 'Cardiology' },
  { role: 'PATIENT', name: 'Ravi Kumar', email: 'patient@clinic.example', password },
];

for (const account of accounts) {
  try {
    await register(account);
    console.log(`Created ${account.role}: ${account.email} / ${password}`);
  } catch (err) {
    if (err.status !== 409) throw err;
    console.log(`Already exists: ${account.email}`);
  }
}
await pool.end();
