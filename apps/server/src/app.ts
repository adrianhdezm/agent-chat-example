import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversationMessages,
  listConversations
} from './controllers/conversation.controller.ts';
import { getHealth } from './controllers/health.controller.ts';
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
  app.get('/api/conversations', listConversations);
  app.post('/api/conversations', createConversation);
  app.get('/api/conversations/:id', getConversation);
  app.delete('/api/conversations/:id', deleteConversation);
  app.get('/api/conversations/:id/messages', listConversationMessages);

  if (webRoot !== undefined) {
    app.use(express.static(webRoot));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
