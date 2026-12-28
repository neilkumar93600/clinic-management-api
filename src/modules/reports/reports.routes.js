import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { writeLimiter } from '../../middleware/rateLimit.js';
import { uploadReport } from '../../middleware/upload.js';
import { idParam, validate } from '../../middleware/validate.js';
import * as controller from './reports.controller.js';
import { listQuery, uploadBody } from './reports.schema.js';

export default Router()
  .post(
    '/reports',
    authorize('PATIENT'),
    writeLimiter, // before the upload, so a refused request is never read into memory
    uploadReport,
    validate({ body: uploadBody }),
    controller.upload,
  )
  .get('/reports', authorize('PATIENT'), validate({ query: listQuery }), controller.listMine)
  .get('/reports/:id/download', validate({ params: idParam }), controller.download)
  .delete('/reports/:id', authorize('PATIENT'), validate({ params: idParam }), controller.remove)
  .get(
    '/patients/:id/reports',
    authorize('DOCTOR'),
    validate({ params: idParam, query: listQuery }),
    controller.listForPatient,
  );
