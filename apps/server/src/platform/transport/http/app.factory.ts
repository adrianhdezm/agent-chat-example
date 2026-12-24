import express, { type Express } from 'express';
import createError from 'http-errors';
import { pinoHttp } from 'pino-http';

import { logger } from '../../logger.ts';
import { LocalOnlyGuard } from '../guards/local-only.guard.ts';
import { MAX_BODY_BYTES } from '../transport.constants.ts';
import type { Controller } from './controller.interface.ts';
import { HealthController } from './health.controller.ts';
import type { HealthIndicator } from './health.interface.ts';
import { httpExceptionFilter } from './http-exception.filter.ts';

/** What the HTTP app is made from. */
export interface AppOptions {
  /** They add the routes of each domain, which this file does not know. */
  readonly controllers: readonly Controller[];
  /** What the health probe asks: the server is up when each of them answers. */
  readonly healthIndicators: readonly HealthIndicator[];
  /** The built client to serve; in development Vite serves it instead. */
  readonly webRoot?: string | undefined;
}

/**
 * The HTTP app, and all that a request goes through in it: the log, the guard, the body parser, the routes, and the filter that answers
 * what any of them throws. It always has the health probe, whatever else it is given.
 */
export function createApp({ controllers, healthIndicators, webRoot }: AppOptions): Express {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(new LocalOnlyGuard().handle);
  app.use(express.json({ limit: MAX_BODY_BYTES }));

  for (const controller of [new HealthController(healthIndicators), ...controllers]) {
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
