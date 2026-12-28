import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';

const COLUMNS = { dateOfBirth: 'date_of_birth', bloodGroup: 'blood_group', allergies: 'allergies' };

/**
 * The one rule for reading a patient's data (profile, reports, notes):
 * the patient, or a doctor with an accepted or completed appointment with them.
 */
export async function canAccessPatient(user, patientId) {
  if (user.role === 'PATIENT') return user.id === patientId;

  const [rows] = await pool.query(
    `SELECT 1 FROM appointments
      WHERE doctor_id = ? AND patient_id = ? AND status IN ('ACCEPTED', 'COMPLETED')
      LIMIT 1`,
    [user.id, patientId],
  );
  return rows.length > 0;
}

export async function assertCanAccessPatient(user, patientId) {
  if (!(await canAccessPatient(user, patientId))) {
    throw new ApiError(403, 'You need an accepted or completed appointment with this patient');
  }
}

export async function getProfile(patientId) {
  const [[profile]] = await pool.query(
    `SELECT u.id, u.name, u.email, p.date_of_birth AS dateOfBirth, p.blood_group AS bloodGroup, p.allergies
       FROM patients p
       JOIN users u ON u.id = p.user_id
      WHERE p.user_id = ?`,
    [patientId],
  );
  if (!profile) throw new ApiError(404, 'Patient not found');
  return profile;
}

export async function updateProfile(patientId, changes) {
  const fields = Object.keys(changes); // only known keys, the schema drops the rest
  const assignments = fields.map((field) => `${COLUMNS[field]} = ?`).join(', ');
  const values = fields.map((field) => changes[field]);
  await pool.query(`UPDATE patients SET ${assignments} WHERE user_id = ?`, [...values, patientId]);
  return getProfile(patientId);
}
