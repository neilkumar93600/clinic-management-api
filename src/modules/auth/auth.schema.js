import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

const account = {
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    // Names are printed in emails, where a line break would let someone add their own paragraphs.
    // Cc = control characters, Zl and Zp = Unicode line and paragraph separators.
    .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, 'Must not contain line breaks or other control characters'),
  email,
  password: z
    .string()
    .min(8)
    // bcrypt ignores everything after byte 72
    .refine((value) => Buffer.byteLength(value) <= 72, 'Too long: maximum 72 bytes'),
};

export const registerBody = z.discriminatedUnion('role', [
  z.object({ ...account, role: z.literal('PATIENT') }),
  z.object({ ...account, role: z.literal('DOCTOR'), specialization: z.string().trim().min(2).max(100) }),
]);

export const loginBody = z.object({ email, password: z.string().min(1) });
