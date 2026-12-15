import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { createThreadSchema } from '@agent-chat/shared';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listThreads(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(req.app.locals.context.store.listThreads());
  } catch (err) {
    next(err);
  }
}

export async function createThread(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Express leaves the body undefined when the request has none, which means a thread with the default title.
    const body = createThreadSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid thread', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(req.app.locals.context.store.createThread(body.data.title));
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
    const thread = req.app.locals.context.store.getThread(params.data.id);
    if (!thread) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    res.json(thread);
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
    const { liveThreadRegistry, store } = req.app.locals.context;
    if (!store.deleteThread(params.data.id)) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    liveThreadRegistry.close(params.data.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
