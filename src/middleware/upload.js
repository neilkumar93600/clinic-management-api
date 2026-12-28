import path from 'node:path';
import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const MAX_BYTES = 5 * 1024 * 1024;

const FILE_TYPES = [
  { mimeType: 'application/pdf', extensions: ['.pdf'], signature: Buffer.from('%PDF-') },
  { mimeType: 'image/jpeg', extensions: ['.jpg', '.jpeg'], signature: Buffer.from([0xff, 0xd8, 0xff]) },
  { mimeType: 'image/png', extensions: ['.png'], signature: Buffer.from('89504e470d0a1a0a', 'hex') },
];

const typeOf = (file) => {
  const extension = path.extname(file.originalname).toLowerCase();
  return FILE_TYPES.find((type) => type.mimeType === file.mimetype && type.extensions.includes(extension));
};

const readForm = multer({
  // Note: whole file in memory, fine at 5 MB. Switch to disk storage if the limit grows.
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5, fieldSize: 10 * 1024 },
  defParamCharset: 'utf8', // keeps non-English file names readable
  fileFilter: (req, file, done) =>
    typeOf(file) ? done(null, true) : done(new ApiError(415, 'Only PDF, JPG/JPEG and PNG files are accepted')),
}).single('file');

/**
 * For a broken body, or a client that disconnects, multer passes on a plain Error without a `code`.
 * ApiError and MulterError are other classes, system errors have a `code` and bugs are TypeErrors or similar,
 * so all of those go through unchanged.
 */
function receive(req, res, next) {
  readForm(req, res, (err) => {
    const isBrokenBody = err?.constructor === Error && !err.code;
    next(isBrokenBody ? new ApiError(400, 'The upload is incomplete or is not valid multipart/form-data') : err);
  });
}

/** The name and MIME type come from the client, so the first bytes of the file must agree with them. */
function checkContent(req, res, next) {
  if (!req.file) throw new ApiError(400, 'A file is required in the "file" field');

  const { signature } = typeOf(req.file);
  if (!req.file.buffer.subarray(0, signature.length).equals(signature)) {
    throw new ApiError(415, 'File content does not match its type');
  }
  next();
}

export const uploadReport = [receive, checkContent];
