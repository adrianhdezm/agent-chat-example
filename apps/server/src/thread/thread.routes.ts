import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newThreadSchema } from '@cortex/protocol';

import type { ThreadService } from './thread.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

const listThreads =
  (threads: ThreadService): RequestHandler =>
  async (req, res) => {
    res.json(threads.list());
  };

const createThread =
  (threads: ThreadService): RequestHandler =>
  async (req, res) => {
    // Express leaves the body undefined when the request has none, which means a thread with the default title.
    const body = newThreadSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid thread', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(threads.create(body.data.title));
  };

const deleteThread =
  (threads: ThreadService): RequestHandler =>
  async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    threads.delete(params.data.id);
    res.status(204).end();
  };

/** Adds the routes of the threads to the app. */
export function addThreadRoutes(app: Express, threads: ThreadService): void {
  app.get('/api/threads', listThreads(threads));
  app.post('/api/threads', createThread(threads));
  app.delete('/api/threads/:id', deleteThread(threads));
}
