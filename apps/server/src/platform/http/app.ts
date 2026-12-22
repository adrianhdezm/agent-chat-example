import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import { logger } from '../logger.ts';
import { errorHandler } from './error.middleware.ts';
import { localOnlyHandler } from './local-only.middleware.ts';
import { notFoundHandler } from './not-found.middleware.ts';

/**
 * The HTTP app. `addRoutes` adds the routes of each domain, which this file does not know. `webRoot` is the built client to serve; in
 * development Vite serves it instead.
 */
export function createApp(addRoutes: (app: Express) => void, webRoot?: string): Express {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(localOnlyHandler);
  app.use(express.json());

  addRoutes(app);

  if (webRoot !== undefined) {
    app.use(express.static(webRoot));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
