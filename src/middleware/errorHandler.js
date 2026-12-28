import { STATUS_CODES } from 'node:http';
import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

export function notFound(req) {
  throw new ApiError(404, `Route not found: ${req.method} ${req.path}`);
}

function toApiError(err) {
  if (err instanceof ApiError) return err;
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return new ApiError(413, 'File is larger than 5 MB');
    return new ApiError(400, `${err.message}: send one file in the "file" field and a "title"`);
  }
  if (err.status >= 400 && err.status < 500) {
    // Body errors (they have a `type`) explain themselves. Others can contain server paths, so stay generic.
    return new ApiError(err.status, err.type ? err.message : STATUS_CODES[err.status]);
  }
  return null;
}

// Express recognises an error handler by its four parameters.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const known = toApiError(err);
  // ENOENT means the file of a saved report is missing. The client gets a 404, but someone has to look into it.
  // Log only the stack: database errors also carry the full SQL, which contains patient data.
  if (!known || err.code === 'ENOENT') console.error(`${req.method} ${req.path} failed:`, err.stack);

  const { status, message, details } = known ?? new ApiError(500, 'Internal server error');
  res.status(status).json({ error: { message, details } });
}
