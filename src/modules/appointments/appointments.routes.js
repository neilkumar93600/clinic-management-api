import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { writeLimiter } from '../../middleware/rateLimit.js';
import { idParam, validate } from '../../middleware/validate.js';
import * as controller from './appointments.controller.js';
import { createBody, listQuery, statusBody } from './appointments.schema.js';

export default Router()
  .post('/appointments', authorize('PATIENT'), writeLimiter, validate({ body: createBody }), controller.create)
  .get('/appointments', validate({ query: listQuery }), controller.list)
  .patch(
    '/appointments/:id/status',
    authorize('DOCTOR'),
    validate({ params: idParam, body: statusBody }),
    controller.updateStatus,
  );
