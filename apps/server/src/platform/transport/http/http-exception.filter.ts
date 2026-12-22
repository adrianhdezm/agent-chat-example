import type { ErrorRequestHandler } from 'express';
import createError from 'http-errors';

import { AppError } from '../../errors/app.error.ts';
import { STATUS_OF_ERROR } from '../transport.constants.ts';

/** Answers what was thrown, anywhere below the app: `{ status: 'error', message }`, the message only when the error is exposed. */
export const httpExceptionFilter: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  // The HTTP error it stands for: what HTTP code threw as it is, a refusal by its kind, and anything else a 500.
  const refusal =
    err instanceof AppError ? createError(STATUS_OF_ERROR[err.kind], err.clientMessage, { expose: true, cause: err }) : undefined;
  const httpError = createError.isHttpError(err) ? err : refusal;
  const status = httpError?.status ?? 500;
  const message = httpError?.expose ? httpError.message : 'Internal Server Error';
  if (status >= 500) {
    req.log.error({ err }, message);
  } else {
    req.log.warn({ err }, message);
  }
  res.status(status).json({ status: 'error', message });
};
