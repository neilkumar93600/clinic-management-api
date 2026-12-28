import { Router } from 'express';
import { authenticate } from './middleware/authenticate.js';
import appointments from './modules/appointments/appointments.routes.js';
import auth from './modules/auth/auth.routes.js';
import doctors from './modules/doctors/doctors.routes.js';
import notes from './modules/notes/notes.routes.js';
import patients from './modules/patients/patients.routes.js';
import reports from './modules/reports/reports.routes.js';

export default Router()
  .use(auth)
  .use(authenticate) // everything below needs a valid token
  .use(doctors, patients, appointments, reports, notes);
