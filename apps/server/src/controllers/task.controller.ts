import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { createTaskSchema } from '@agent-chat/shared';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listTasks(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(req.app.locals.context.store.listTasks());
  } catch (err) {
    next(err);
  }
}

export async function createTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Express leaves the body undefined when the request has none, which means a task with the default title.
    const body = createTaskSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid task', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(req.app.locals.context.store.createTask(body.data.title));
  } catch (err) {
    next(err);
  }
}

export async function getTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid task id', { expose: true, cause: z.flattenError(params.error) });
    }
    const task = req.app.locals.context.store.getTask(params.data.id);
    if (!task) {
      throw createError(404, 'Task not found', { expose: true });
    }
    res.json(task);
  } catch (err) {
    next(err);
  }
}

export async function listTaskMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid task id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { store } = req.app.locals.context;
    if (!store.getTask(params.data.id)) {
      throw createError(404, 'Task not found', { expose: true });
    }
    res.json(store.getMessages(params.data.id));
  } catch (err) {
    next(err);
  }
}

export async function deleteTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid task id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { sessions, store } = req.app.locals.context;
    if (!store.deleteTask(params.data.id)) {
      throw createError(404, 'Task not found', { expose: true });
    }
    sessions.close(params.data.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
