import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { findAppointment } from '../appointments/appointments.service.js';
import { canAccessPatient } from '../patients/patients.service.js';

const SELECT_NOTE = `
  SELECT n.id, n.appointment_id AS appointmentId, n.note, u.name AS doctorName, n.created_at AS createdAt
    FROM doctor_notes n
    JOIN appointments a ON a.id = n.appointment_id
    JOIN users u ON u.id = a.doctor_id`;

export async function create(doctorId, appointmentId, note) {
  const appointment = await findAppointment(appointmentId);
  if (appointment?.doctorId !== doctorId) throw new ApiError(404, 'Appointment not found');
  if (!['ACCEPTED', 'COMPLETED'].includes(appointment.status)) {
    throw new ApiError(409, `Cannot add a note to a ${appointment.status} appointment`);
  }

  const [{ insertId }] = await pool.query('INSERT INTO doctor_notes (appointment_id, note) VALUES (?, ?)', [
    appointmentId,
    note,
  ]);
  const [[created]] = await pool.query(`${SELECT_NOTE} WHERE n.id = ?`, [insertId]);
  return created;
}

export async function list(user, appointmentId) {
  const appointment = await findAppointment(appointmentId);
  if (!appointment || !(await canAccessPatient(user, appointment.patientId))) {
    throw new ApiError(404, 'Appointment not found');
  }
  const [rows] = await pool.query(`${SELECT_NOTE} WHERE n.appointment_id = ? ORDER BY n.id`, [appointmentId]);
  return rows;
}
