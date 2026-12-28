import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 10,
  timezone: 'Z', // JS dates are written and read as UTC
  dateStrings: ['DATE'], // a date of birth has no time zone, keep it as YYYY-MM-DD
});

// CURRENT_TIMESTAMP must be UTC too, whatever the server's own time zone is.
pool.on('connection', (connection) => connection.query("SET time_zone = '+00:00'"));

/** Runs `work` in a transaction: commits if it resolves, rolls back if it throws. */
export async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (err) {
    // A failed rollback must not hide the first error. The connection may still hold the open
    // transaction, so close it: release() then does not put it back into the pool.
    await connection.rollback().catch(() => connection.destroy());
    throw err;
  } finally {
    connection.release();
  }
}
