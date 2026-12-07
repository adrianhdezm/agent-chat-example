import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { createChatSchema } from '@agent-chat/shared';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listChats(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(req.app.locals.context.store.listChats());
  } catch (err) {
    next(err);
  }
}

export async function createChat(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Express leaves the body undefined when the request has none, which means a chat with the default title.
    const body = createChatSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid chat', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(req.app.locals.context.store.createChat(body.data.title));
  } catch (err) {
    next(err);
  }
}

export async function getChat(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid chat id', { expose: true, cause: z.flattenError(params.error) });
    }
    const chat = req.app.locals.context.store.getChat(params.data.id);
    if (!chat) {
      throw createError(404, 'Chat not found', { expose: true });
    }
    res.json(chat);
  } catch (err) {
    next(err);
  }
}

export async function listChatMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid chat id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { store } = req.app.locals.context;
    if (!store.getChat(params.data.id)) {
      throw createError(404, 'Chat not found', { expose: true });
    }
    res.json(store.getMessages(params.data.id));
  } catch (err) {
    next(err);
  }
}

export async function deleteChat(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid chat id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { sessions, store } = req.app.locals.context;
    if (!store.deleteChat(params.data.id)) {
      throw createError(404, 'Chat not found', { expose: true });
    }
    sessions.close(params.data.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
