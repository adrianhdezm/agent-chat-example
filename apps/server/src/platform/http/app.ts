import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import { logger } from '../logger.ts';
import type { Controller } from './controller.interface.ts';
import { httpExceptionFilter } from './http-exception.filter.ts';
import { localOnlyHandler } from './local-only.middleware.ts';
import { notFoundHandler } from './not-found.middleware.ts';

/**
 * The HTTP app. `controllers` add the routes of each domain, which this file does not know. `webRoot` is the built client to serve; in
 * development Vite serves it instead.
 */
export function createApp(controllers: readonly Controller[], webRoot?: string): Express {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(localOnlyHandler);
  app.use(express.json());

  for (const controller of controllers) {
    controller.addRoutes(app);
  }

  if (webRoot !== undefined) {
    app.use(express.static(webRoot));
  }

  app.use(notFoundHandler);
  app.use(httpExceptionFilter);
  return app;
}
