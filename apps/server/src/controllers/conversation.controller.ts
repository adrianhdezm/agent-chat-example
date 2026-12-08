import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { createConversationSchema } from '@agent-chat/shared';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listConversations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(req.app.locals.context.store.listConversations());
  } catch (err) {
    next(err);
  }
}

export async function createConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Express leaves the body undefined when the request has none, which means a conversation with the default title.
    const body = createConversationSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid conversation', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(req.app.locals.context.store.createConversation(body.data.title));
  } catch (err) {
    next(err);
  }
}

export async function getConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid conversation id', { expose: true, cause: z.flattenError(params.error) });
    }
    const conversation = req.app.locals.context.store.getConversation(params.data.id);
    if (!conversation) {
      throw createError(404, 'Conversation not found', { expose: true });
    }
    res.json(conversation);
  } catch (err) {
    next(err);
  }
}

export async function listConversationMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid conversation id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { store } = req.app.locals.context;
    if (!store.getConversation(params.data.id)) {
      throw createError(404, 'Conversation not found', { expose: true });
    }
    res.json(store.getMessages(params.data.id));
  } catch (err) {
    next(err);
  }
}

export async function deleteConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid conversation id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { sessions, store } = req.app.locals.context;
    if (!store.deleteConversation(params.data.id)) {
      throw createError(404, 'Conversation not found', { expose: true });
    }
    sessions.close(params.data.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
