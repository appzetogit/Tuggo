import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

export const notFound = (req, _res, next) =>
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));

export const errorHandler = (err, _req, res, _next) => {
  let status = err.status || 500;
  let message = err.message;
  let details = err.details;

  if (err.name === 'MulterError') status = 400;
  if (err.name === 'VersionError') {
    status = 409;
    message = 'This record changed in the meantime. Please reload.';
  }
  if (err.code === 11000) {
    status = 409;
    message = 'This record already exists';
  }
  if (err instanceof ZodError) {
    status = 400;
    message = 'Validation failed';
    details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  }
  if (status >= 500) {
    logger.error(err);
    message = 'Internal server error';
    details = undefined;
  }
  res.status(status).json({ success: false, message, details });
};
