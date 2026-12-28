import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

const account = {
  name: z.string().trim().min(2).max(100),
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
