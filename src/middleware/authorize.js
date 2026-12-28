import { ApiError } from '../utils/ApiError.js';

/** Allows only the given role. Use after `authenticate`. */
export const authorize = (role) => (req, res, next) => {
  if (req.user.role !== role) throw new ApiError(403, `Only a ${role.toLowerCase()} can do this`);
  next();
};
