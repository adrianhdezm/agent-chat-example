import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import { getHealth } from './controllers/health.controller.ts';
import { createTask, deleteTask, getTask, listTaskMessages, listTasks } from './controllers/task.controller.ts';
import { logger } from './logger.ts';
import { errorHandler } from './middlewares/error.middleware.ts';
import { localOnlyHandler } from './middlewares/local-only.middleware.ts';
import { notFoundHandler } from './middlewares/not-found.middleware.ts';
import type { AppContext } from './models/app-context.model.ts';

/** The HTTP app. `webRoot` is the built client to serve; in development Vite serves it instead. */
export function createApp(context: AppContext, webRoot?: string): Express {
  const app = express();
  app.locals.context = context;

  app.use(pinoHttp({ logger }));
  app.use(localOnlyHandler);
  app.use(express.json());

  app.get('/health', getHealth);
  app.get('/api/tasks', listTasks);
  app.post('/api/tasks', createTask);
  app.get('/api/tasks/:id', getTask);
  app.delete('/api/tasks/:id', deleteTask);
  app.get('/api/tasks/:id/messages', listTaskMessages);

  if (webRoot !== undefined) {
    app.use(express.static(webRoot));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
