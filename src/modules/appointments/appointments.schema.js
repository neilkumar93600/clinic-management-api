import { z } from 'zod';
import { pageQuery } from '../../middleware/validate.js';

export const createBody = z.object({
  doctorId: z.number().int().positive(),
  date: z.iso
    .datetime({ offset: true, error: 'Use ISO 8601 with a time zone, e.g. 2027-01-15T10:30:00Z' })
    .transform((value) => new Date(value))
    .refine((date) => date > new Date(), 'Must be in the future')
    .refine((date) => date.getUTCFullYear() < 2100, 'Too far in the future'),
  reason: z.string().trim().min(3).max(500),
});

export const listQuery = z.object({
  status: z.enum(['REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED']).optional(),
  ...pageQuery,
});

export const statusBody = z.object({ status: z.enum(['ACCEPTED', 'REJECTED', 'COMPLETED']) });
