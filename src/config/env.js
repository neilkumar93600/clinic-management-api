import path from 'node:path';
import { z } from 'zod';

try {
  process.loadEnvFile(); // variables that are already set win over .env
} catch (err) {
  if (err.code !== 'ENOENT') throw err; // no .env file is fine: Docker and hosts set real variables
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // At least 1: an empty PORT= is read as 0, which would start on a random port
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().startsWith('mysql://'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().regex(/^\d+[smhd]$/, 'use a value like 30m, 12h or 1d').default('1d'),
  SMTP_URL: z.string().regex(/^smtps?:\/\//, 'must start with smtp:// or smtps://'),
  MAIL_FROM: z.string().min(1),
  STORAGE_DIR: z.string().default('storage/reports').transform((dir) => path.resolve(dir)),
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

const result = schema.safeParse(process.env);
if (!result.success) {
  console.error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  process.exit(1);
}

export const env = result.data;
