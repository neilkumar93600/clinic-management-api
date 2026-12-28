import { Router } from 'express';
import { authLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import { loginBody, registerBody } from './auth.schema.js';

export default Router()
  .post('/auth/register', authLimiter, validate({ body: registerBody }), controller.register)
  .post('/auth/login', authLimiter, validate({ body: loginBody }), controller.login);
