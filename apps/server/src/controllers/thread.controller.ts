import type { Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newThreadSchema } from '@cortex/protocol';

const paramsSchema = z.strictObject({ id: z.uuid() });

export async function listThreads(req: Request, res: Response): Promise<void> {
  res.json(req.app.locals.context.liveThreadRegistryService.list());
}

export async function createThread(req: Request, res: Response): Promise<void> {
  // Express leaves the body undefined when the request has none, which means a thread with the default title.
  const body = newThreadSchema.safeParse(req.body ?? {});
  if (!body.success) {
    throw createError(400, 'Invalid thread', { expose: true, cause: z.flattenError(body.error) });
  }
  res.status(201).json(req.app.locals.context.liveThreadRegistryService.create(body.data.title));
}

export async function deleteThread(req: Request, res: Response): Promise<void> {
  const params = paramsSchema.safeParse(req.params);
  if (!params.success) {
    throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
  }
  req.app.locals.context.liveThreadRegistryService.delete(params.data.id);
  res.status(204).end();
}
