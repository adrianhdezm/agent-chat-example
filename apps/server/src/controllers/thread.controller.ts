import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { type UnsavedWork, newThreadSchema } from '@cortex/protocol';

import { toThreadMessage } from '../helpers/thread-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

function toHttpError(err: unknown): unknown {
  if (err instanceof NotFoundError) {
    return createError(404, 'Thread not found', { expose: true, cause: err });
  }
  return err instanceof ConflictError ? createError(409, err.message, { expose: true, cause: err }) : err;
}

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
    res.status(201).json(req.app.locals.context.liveThreadRegistry.create(body.data));
  } catch (err) {
    next(toHttpError(err));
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

/** What is lost when the thread is deleted: nothing while others share its files. */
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
    const { workingCopyId } = thread;
    const isLast = workingCopyId !== null && threadDao.countInWorkingCopy({ workingCopyId }) === 1;
    const nothing: UnsavedWork = { changedFiles: 0, unpushedCommits: 0 };
    res.json(isLast ? await workingCopyRegistry.unsavedWork(workingCopyId) : nothing);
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
