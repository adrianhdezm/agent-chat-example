import type { ErrorRequestHandler } from 'express';
import createError from 'http-errors';

import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';

/** The HTTP error an error stands for: what the services throw has a status of its own, and anything else is a 500. */
function toHttpError(err: unknown): createError.HttpError | undefined {
  if (createError.isHttpError(err)) {
    return err;
  }
  if (err instanceof NotFoundError) {
    return createError(404, `${err.resource} not found`, { expose: true, cause: err });
  }
  return err instanceof ConflictError ? createError(409, err.message, { expose: true, cause: err }) : undefined;
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const httpError = toHttpError(err);
  const status = httpError?.status ?? 500;
  const message = httpError?.expose ? httpError.message : 'Internal Server Error';
  if (status >= 500) {
    req.log.error({ err }, message);
  } else {
    req.log.warn({ err }, message);
  }
  res.status(status).json({ status: 'error', message });
};
