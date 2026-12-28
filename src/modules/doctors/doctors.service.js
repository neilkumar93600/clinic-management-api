import { pool } from '../../config/db.js';

/** Partial, case-insensitive match. An empty specialization returns every doctor. */
export async function search({ specialization, page, limit }) {
  const pattern = `%${specialization.replace(/[\\%_]/g, '\\$&')}%`; // treat % and _ as plain text
  const [rows] = await pool.query(
    `SELECT u.id, u.name, d.specialization
       FROM doctors d
       JOIN users u ON u.id = d.user_id
      WHERE d.specialization LIKE ?
      ORDER BY u.name, u.id
      LIMIT ? OFFSET ?`,
    [pattern, limit, (page - 1) * limit],
  );
  return rows;
}
