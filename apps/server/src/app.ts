import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';

import { createChat, deleteChat, getChat, listChatMessages, listChats } from './controllers/chat.controller.ts';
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
  app.get('/api/chats', listChats);
  app.post('/api/chats', createChat);
  app.get('/api/chats/:id', getChat);
  app.delete('/api/chats/:id', deleteChat);
  app.get('/api/chats/:id/messages', listChatMessages);

  if (webRoot !== undefined) {
    app.use(express.static(webRoot));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
