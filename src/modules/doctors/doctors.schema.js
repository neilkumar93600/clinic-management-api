import { z } from 'zod';
import { pageQuery } from '../../middleware/validate.js';

export const searchQuery = z.object({ specialization: z.string().trim().max(100).default(''), ...pageQuery });
