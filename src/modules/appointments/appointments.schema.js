import { z } from 'zod';
import { pageQuery } from '../../middleware/validate.js';

export const createBody = z.object({
  doctorId: z.number().int().positive(),
  date: z
    .union([z.iso.date(), z.iso.datetime({ offset: true })], {
      error: 'Use a date (2099-01-15) or a date and time with a time zone (2099-01-15T10:30:00Z)',
    })
    // A date alone means 00:00 UTC. Milliseconds are dropped, because MySQL would round them up to the next second.
    .transform((value) => new Date(new Date(value).setUTCMilliseconds(0)))
    .refine((date) => date > new Date(), 'Must be in the future')
    .refine((date) => date.getUTCFullYear() < 2100, 'Too far in the future'),
  reason: z.string().trim().min(3).max(500),
});

export const listQuery = z.object({
  status: z.enum(['REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED']).optional(),
  ...pageQuery,
});

export const statusBody = z.object({ status: z.enum(['ACCEPTED', 'REJECTED', 'COMPLETED']) });
