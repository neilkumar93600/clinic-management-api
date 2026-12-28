import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pool, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { canAccessPatient } from '../patients/patients.service.js';

await mkdir(env.STORAGE_DIR, { recursive: true });

const pathOf = (storedName) => path.join(env.STORAGE_DIR, storedName);

const SELECT_REPORT = `
  SELECT id, title, original_name AS fileName, mime_type AS mimeType, size_bytes AS sizeBytes, created_at AS createdAt
    FROM medical_reports`;

export async function upload(patientId, title, file) {
  // Random name on disk: no overwrites, and only a checked extension comes from the client.
  const storedName = randomUUID() + path.extname(file.originalname).toLowerCase();
  let insertId;

  try {
    await writeFile(pathOf(storedName), file.buffer, { flag: 'wx' });
    [{ insertId }] = await pool.query(
      `INSERT INTO medical_reports (patient_id, title, original_name, stored_name, mime_type, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [patientId, title, file.originalname.slice(-255), storedName, file.mimetype, file.size],
    );
  } catch (err) {
    // `fatal` is a connection failure, so it is unknown whether the row was saved. Keep the file then:
    // an unused file only takes space, but a listed report without its file is lost medical data.
    if (!err.fatal) await rm(pathOf(storedName), { force: true });
    throw err;
  }

  // Outside the try: the row exists now, so an error here must not remove the file.
  const [[report]] = await pool.query(`${SELECT_REPORT} WHERE id = ?`, [insertId]);
  return report;
}

export async function list(patientId, { page, limit }) {
  const [rows] = await pool.query(
    `${SELECT_REPORT} WHERE patient_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [patientId, limit, (page - 1) * limit],
  );
  return rows;
}

export async function getForDownload(user, id) {
  const [[report]] = await pool.query(
    `SELECT patient_id AS patientId, original_name AS fileName, stored_name AS storedName, mime_type AS mimeType
       FROM medical_reports WHERE id = ?`,
    [id],
  );
  // Same answer for "does not exist" and "not yours", so ids cannot be probed.
  if (!report || !(await canAccessPatient(user, report.patientId))) throw new ApiError(404, 'Report not found');
  return report;
}

export async function remove(patientId, id) {
  await withTransaction(async (connection) => {
    const [[report]] = await connection.query(
      'SELECT stored_name AS storedName FROM medical_reports WHERE id = ? AND patient_id = ? FOR UPDATE',
      [id, patientId],
    );
    if (!report) throw new ApiError(404, 'Report not found');

    await connection.query('DELETE FROM medical_reports WHERE id = ?', [id]);
    // If this fails the row comes back, so the patient can try again and no file is left behind.
    await rm(pathOf(report.storedName), { force: true });
  });
}
