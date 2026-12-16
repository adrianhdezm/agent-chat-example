import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newThreadSchema } from '@agent-chat/protocol';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listThreads(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { store, liveThreadRegistry } = req.app.locals.context;
    res.json(store.listThreads().map((thread) => liveThreadRegistry.describe(thread)));
  } catch (err) {
    next(err);
  }
}

export async function createThread(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Express leaves the body undefined when the request has none, which means a thread with the default title.
    const body = newThreadSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid thread', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(req.app.locals.context.liveThreadRegistry.create(body.data.title));
  } catch (err) {
    next(err);
  }
}

export async function getThread(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { store, liveThreadRegistry } = req.app.locals.context;
    const thread = store.getThread(params.data.id);
    if (!thread) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    res.json(liveThreadRegistry.describe(thread));
  } catch (err) {
    next(err);
  }
}

export async function listThreadMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { store } = req.app.locals.context;
    if (!store.getThread(params.data.id)) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    res.json(store.getMessages(params.data.id));
  } catch (err) {
    next(err);
  }
}

export async function deleteThread(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    if (!req.app.locals.context.liveThreadRegistry.delete(params.data.id)) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
