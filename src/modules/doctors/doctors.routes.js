import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import * as controller from './doctors.controller.js';
import { searchQuery } from './doctors.schema.js';

export default Router().get('/doctors', validate({ query: searchQuery }), controller.search);
