import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  notifyDoctorOfRequest,
  notifyPatientOfAcceptance,
  notifyPatientOfRejection,
} from '../notifications/notifications.service.js';

const SELECT_APPOINTMENT = `
  SELECT a.id, a.appointment_date AS date, a.reason, a.status, a.created_at AS createdAt,
         a.patient_id AS patientId, pu.name AS patientName, pu.email AS patientEmail,
         a.doctor_id AS doctorId, du.name AS doctorName, du.email AS doctorEmail, d.specialization
    FROM appointments a
    JOIN users pu ON pu.id = a.patient_id
    JOIN users du ON du.id = a.doctor_id
    JOIN doctors d ON d.user_id = a.doctor_id`;

/** The status an appointment must have before it can move to the new one. */
const REQUIRED_STATUS = { ACCEPTED: 'REQUESTED', REJECTED: 'REQUESTED', COMPLETED: 'ACCEPTED' };

const toResponse = (row) => ({
  id: row.id,
  date: row.date,
  reason: row.reason,
  status: row.status,
  patient: { id: row.patientId, name: row.patientName },
  doctor: { id: row.doctorId, name: row.doctorName, specialization: row.specialization },
  createdAt: row.createdAt,
});

export async function findAppointment(id) {
  const [[row]] = await pool.query(`${SELECT_APPOINTMENT} WHERE a.id = ?`, [id]);
  return row;
}

export async function create(patientId, { doctorId, date, reason }) {
  const [doctors] = await pool.query('SELECT 1 FROM doctors WHERE user_id = ?', [doctorId]);
  if (!doctors.length) throw new ApiError(404, 'Doctor not found');

  const [{ insertId }] = await pool.query(
    'INSERT INTO appointments (patient_id, doctor_id, appointment_date, reason) VALUES (?, ?, ?, ?)',
    [patientId, doctorId, date, reason],
  );
  const appointment = await findAppointment(insertId);
  notifyDoctorOfRequest(appointment); // not awaited on purpose
  return toResponse(appointment);
}

export async function list(user, { status, page, limit }) {
  const owner = user.role === 'DOCTOR' ? 'a.doctor_id' : 'a.patient_id';
  const [rows] = await pool.query(
    `${SELECT_APPOINTMENT}
      WHERE ${owner} = ? ${status ? 'AND a.status = ?' : ''}
      ORDER BY a.appointment_date DESC, a.id DESC
      LIMIT ? OFFSET ?`,
    [user.id, ...(status ? [status] : []), limit, (page - 1) * limit],
  );
  return rows.map(toResponse);
}

export async function updateStatus(doctorId, id, status) {
  // Read first: once the status is saved, no other query can fail and stop the email.
  const appointment = await findAppointment(id);
  if (appointment?.doctorId !== doctorId) throw new ApiError(404, 'Appointment not found');

  // Every rule is inside the UPDATE, so two requests at the same moment cannot both succeed.
  const noteRule =
    status === 'COMPLETED' ? 'AND EXISTS (SELECT 1 FROM doctor_notes n WHERE n.appointment_id = appointments.id)' : '';
  const [result] = await pool.query(
    `UPDATE appointments SET status = ? WHERE id = ? AND doctor_id = ? AND status = ? ${noteRule}`,
    [status, id, doctorId, REQUIRED_STATUS[status]],
  );

  if (!result.affectedRows) {
    // Read again, because another request may have changed the status since the first read.
    const current = await findAppointment(id);
    throw new ApiError(
      409,
      current.status === REQUIRED_STATUS[status]
        ? 'Add a doctor note before completing the appointment'
        : `Cannot change the status from ${current.status} to ${status}`,
    );
  }

  if (status === 'ACCEPTED') notifyPatientOfAcceptance(appointment);
  if (status === 'REJECTED') notifyPatientOfRejection(appointment);
  return toResponse({ ...appointment, status });
}
