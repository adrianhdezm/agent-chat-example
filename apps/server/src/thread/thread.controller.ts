import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newThreadSchema, threadChangesSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { ThreadService } from './thread.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/** The routes of the threads. */
export class ThreadController implements Controller {
  readonly #threadService: ThreadService;

  constructor(threadService: ThreadService) {
    this.#threadService = threadService;
  }

  addRoutes(app: Express): void {
    app.get('/api/threads', this.#listThreads);
    app.get('/api/threads/:id/diff', this.#diffThread);
    app.post('/api/threads', this.#createThread);
    app.patch('/api/threads/:id', this.#updateThread);
    app.delete('/api/threads/:id', this.#deleteThread);
  }

  readonly #listThreads: RequestHandler = async (req, res) => {
    res.json(this.#threadService.list());
  };

  readonly #diffThread: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const diffs = await this.#threadService.diff(params.data.id);
    res.json(diffs);
  };

  readonly #createThread: RequestHandler = async (req, res) => {
    // Express leaves the body undefined when the request has none, which means a thread with the default title.
    const body = newThreadSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw createError(400, 'Invalid thread', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(this.#threadService.create(body.data));
  };

  readonly #updateThread: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = threadChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid thread', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#threadService.rename(params.data.id, body.data.title));
  };

  readonly #deleteThread: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#threadService.delete(params.data.id);
    res.status(204).end();
  };
}
