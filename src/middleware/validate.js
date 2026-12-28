import { z } from 'zod';
import { ApiError } from '../utils/ApiError.js';

/**
 * Checks parts of the request against zod schemas, e.g. validate({ params, body }).
 * Clean values go to req.valid, because req.query is read-only in Express 5.
 */
export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  const details = [];

  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) req.valid[part] = result.data;
    else details.push(...result.error.issues.map((i) => ({ field: i.path.join('.') || part, message: i.message })));
  }

  if (details.length) throw new ApiError(400, 'Validation failed', details);
  next();
};

/** Shared schema pieces. */
export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
