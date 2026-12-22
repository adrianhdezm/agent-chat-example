import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import { createAgent, deleteAgent, listAgents, updateAgent } from '../../agent/agent.routes.ts';
import { listHarnesses } from '../../harness/harness.routes.ts';
import { createThread, deleteThread, listThreads } from '../../thread/thread.routes.ts';
import type { AppContext } from '../app-context.ts';
import { logger } from '../logger.ts';
import { errorHandler } from './error.middleware.ts';
import { getHealth } from './health.routes.ts';
import { localOnlyHandler } from './local-only.middleware.ts';
import { notFoundHandler } from './not-found.middleware.ts';

function addRoutes(app: Express): void {
  app.get('/health', getHealth);
  app.get('/api/harnesses', listHarnesses);
  app.get('/api/agents', listAgents);
  app.post('/api/agents', createAgent);
  app.patch('/api/agents/:id', updateAgent);
  app.delete('/api/agents/:id', deleteAgent);
  app.get('/api/threads', listThreads);
  app.post('/api/threads', createThread);
  app.delete('/api/threads/:id', deleteThread);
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
