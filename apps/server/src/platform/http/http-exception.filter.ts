import type { ErrorRequestHandler } from 'express';
import createError from 'http-errors';

import { clientMessageOf } from '../errors/client-message.ts';
import { NotFoundError } from '../errors/not-found.error.ts';

/** The HTTP error an error stands for: what the services throw to refuse is a 404 or a 409 that says why, and anything else a 500. */
function toHttpError(err: unknown): createError.HttpError | undefined {
  if (createError.isHttpError(err)) {
    return err;
  }
  const message = clientMessageOf(err);
  if (message === undefined) {
    return undefined;
  }
  return createError(err instanceof NotFoundError ? 404 : 409, message, { expose: true, cause: err });
}

export const httpExceptionFilter: ErrorRequestHandler = (err: unknown, req, res, next) => {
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
