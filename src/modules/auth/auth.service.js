import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

const HASH_ROUNDS = 10;

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = await bcrypt.hash('no such user', HASH_ROUNDS);

export async function register({ name, email, password, role, specialization }) {
  const passwordHash = await bcrypt.hash(password, HASH_ROUNDS);

  try {
    return await withTransaction(async (connection) => {
      const [{ insertId: id }] = await connection.query(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, passwordHash, role],
      );
      if (role === 'DOCTOR') {
        await connection.query('INSERT INTO doctors (user_id, specialization) VALUES (?, ?)', [id, specialization]);
      } else {
        await connection.query('INSERT INTO patients (user_id) VALUES (?)', [id]);
      }
      return { id, name, email, role, specialization };
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'Email is already registered');
    throw err;
  }
}

export async function login({ email, password }) {
  const [[user]] = await pool.query('SELECT id, name, email, role, password_hash FROM users WHERE email = ?', [email]);

  const passwordMatches = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !passwordMatches) throw new ApiError(401, 'Invalid email or password');

  const token = jwt.sign({ role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn: env.JWT_EXPIRES_IN,
  });
  return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
}
