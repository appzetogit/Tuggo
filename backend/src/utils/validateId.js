import { isValidObjectId } from 'mongoose';
import { ApiError } from './ApiError.js';

export const validateId = (_req, _res, next, id) =>
  next(isValidObjectId(id) ? undefined : new ApiError(404, 'Not found'));
