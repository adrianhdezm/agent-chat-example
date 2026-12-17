import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import { createAgent, deleteAgent, listAgents, updateAgent } from './controllers/agent.controller.ts';
import { createEnvironment, listEnvironments, updateEnvironment } from './controllers/environment.controller.ts';
import { listHarnesses } from './controllers/harness.controller.ts';
import { getHealth } from './controllers/health.controller.ts';
import { createThread, deleteThread, getThread, listThreadMessages, listThreads } from './controllers/thread.controller.ts';
import { logger } from './logger.ts';
import { errorHandler } from './middlewares/error.middleware.ts';
import { localOnlyHandler } from './middlewares/local-only.middleware.ts';
import { notFoundHandler } from './middlewares/not-found.middleware.ts';
import type { AppContext } from './models/app-context.model.ts';

function addRoutes(app: Express): void {
  app.get('/health', getHealth);
  app.get('/api/harnesses', listHarnesses);
  app.get('/api/agents', listAgents);
  app.post('/api/agents', createAgent);
  app.patch('/api/agents/:id', updateAgent);
  app.delete('/api/agents/:id', deleteAgent);
  app.get('/api/environments', listEnvironments);
  app.post('/api/environments', createEnvironment);
  app.patch('/api/environments/:id', updateEnvironment);
  app.get('/api/threads', listThreads);
  app.post('/api/threads', createThread);
  app.get('/api/threads/:id', getThread);
  app.delete('/api/threads/:id', deleteThread);
  app.get('/api/threads/:id/messages', listThreadMessages);
}

/** The HTTP app. `webRoot` is the built client to serve; in development Vite serves it instead. */
export function createApp(context: AppContext, webRoot?: string): Express {
  const app = express();
  app.locals.context = context;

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
