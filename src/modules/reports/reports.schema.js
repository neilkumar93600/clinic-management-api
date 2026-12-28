import { z } from 'zod';
import { pageQuery } from '../../middleware/validate.js';

export const uploadBody = z.object({ title: z.string().trim().min(1, 'Title is required').max(150) });

export const listQuery = z.object(pageQuery);
