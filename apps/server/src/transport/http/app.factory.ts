import express, { type Express } from 'express';
import createError from 'http-errors';
import { pinoHttp } from 'pino-http';

import { logger } from '../../logger.ts';
import { localOnlyGuard } from '../guards/local-only.guard.ts';
import type { Controller } from './controller.interface.ts';
import { httpExceptionFilter } from './http-exception.filter.ts';

/**
 * The HTTP app, and all that a request goes through in it: the log, the guard, the body parser, the routes, and the filter that answers
 * what any of them throws. `controllers` add the routes of each domain, which this file does not know. `webRoot` is the built client to
 * serve; in development Vite serves it instead.
 */
export function createApp(controllers: readonly Controller[], webRoot?: string): Express {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(localOnlyGuard);
  app.use(express.json());

  for (const controller of controllers) {
    controller.addRoutes(app);
  }

  if (webRoot !== undefined) {
    app.use(express.static(webRoot));
  }

  // What no route took is an error like any other, for the filter to answer.
  app.use((req, _res, next) => {
    next(createError(404, `Not Found: ${req.method} ${req.path}`, { expose: true }));
  });
  app.use(httpExceptionFilter);
  return app;
}
