import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

// Note: counted in memory, per process. Use a shared store if the API runs on several servers.
const shared = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next) => next(new ApiError(429, 'Too many requests, try again later')),
};

/** Register and login, counted per IP address. */
export const authLimiter = rateLimit({ ...shared, limit: env.AUTH_RATE_LIMIT });

/** Actions that send an email or store a file, counted per user. Use after `authenticate`. */
export const writeLimiter = rateLimit({ ...shared, limit: 30, keyGenerator: (req) => String(req.user.id) });
