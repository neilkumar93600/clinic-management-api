import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';
import { validate } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import * as controller from './auth.controller.js';
import { loginBody, registerBody } from './auth.schema.js';

// ponytail: counted in memory, per process. Use a shared store if the API runs on several servers.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next) => next(new ApiError(429, 'Too many attempts, try again later')),
});

export default Router()
  .post('/auth/register', limiter, validate({ body: registerBody }), controller.register)
  .post('/auth/login', limiter, validate({ body: loginBody }), controller.login);
