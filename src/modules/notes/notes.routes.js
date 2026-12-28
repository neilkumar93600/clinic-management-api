import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { idParam, validate } from '../../middleware/validate.js';
import * as controller from './notes.controller.js';
import { createBody } from './notes.schema.js';

// No edit or delete routes: a note is a permanent record.
export default Router()
  .post(
    '/appointments/:id/notes',
    authorize('DOCTOR'),
    validate({ params: idParam, body: createBody }),
    controller.create,
  )
  .get('/appointments/:id/notes', validate({ params: idParam }), controller.list);
