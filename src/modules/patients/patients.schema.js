import { z } from 'zod';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** Every field is optional; null clears it. */
export const updateProfileBody = z
  .object({
    dateOfBirth: z.iso
      .date()
      .refine((value) => value >= '1900-01-01' && new Date(value) <= new Date(), 'Must be between 1900 and today')
      .nullable(),
    bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
    allergies: z.string().trim().max(1000).nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one of dateOfBirth, bloodGroup, allergies');
