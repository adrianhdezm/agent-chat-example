import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { type UnsavedWork, newThreadSchema } from '@cortex/protocol';

import { toThreadMessage } from '../helpers/thread-row.helper.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listThreads(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { threadDao, liveThreadRegistry } = req.app.locals.context;
    res.json(threadDao.listAll().map((thread) => liveThreadRegistry.describe(thread)));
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
    const { threadDao, liveThreadRegistry } = req.app.locals.context;
    const thread = threadDao.get(params.data);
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
    const { threadDao, threadMessageDao } = req.app.locals.context;
    if (!threadDao.get(params.data)) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    res.json(threadMessageDao.listByThread({ threadId: params.data.id }).map(toThreadMessage));
  } catch (err) {
    next(err);
  }
}

/** What is lost when the thread is deleted. */
export async function getUnsavedWork(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { threadDao, workingCopyRegistry } = req.app.locals.context;
    const thread = threadDao.get(params.data);
    if (!thread) {
      throw createError(404, 'Thread not found', { expose: true });
    }
    const nothing: UnsavedWork = { otherFiles: 0, changedFiles: 0, unpushedCommits: 0 };
    res.json(thread.workingCopyId === null ? nothing : await workingCopyRegistry.unsavedWork(thread.workingCopyId));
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
