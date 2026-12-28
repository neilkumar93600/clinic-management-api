import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { idParam, validate } from '../../middleware/validate.js';
import * as controller from './patients.controller.js';
import { updateProfileBody } from './patients.schema.js';

export default Router()
  .get('/patients/me', authorize('PATIENT'), controller.getMine)
  .patch('/patients/me', authorize('PATIENT'), validate({ body: updateProfileBody }), controller.updateMine)
  .get('/patients/:id', authorize('DOCTOR'), validate({ params: idParam }), controller.getOne);
