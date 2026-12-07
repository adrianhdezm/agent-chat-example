import type { RequestHandler } from 'express';
import createError from 'http-errors';

import { isLocalRequest } from '../helpers/local-request.helper.ts';

export const localOnlyHandler: RequestHandler = (req, _res, next) => {
  next(isLocalRequest(req.headers) ? undefined : createError(403, 'Only pages on this machine may use this server', { expose: true }));
};
