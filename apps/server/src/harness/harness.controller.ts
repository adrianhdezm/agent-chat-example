import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { harnessChangesSchema, harnessIdSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { HarnessService } from './harness.service.ts';

const paramsSchema = z.strictObject({ id: harnessIdSchema });

/** The routes of the harnesses: how the login of each stands, the model of each, and which one new threads are with. */
export class HarnessController implements Controller {
  readonly #harnessService: HarnessService;

  constructor(harnessService: HarnessService) {
    this.#harnessService = harnessService;
  }

  addRoutes(app: Express): void {
    app.get('/api/harnesses', this.#listHarnesses);
    app.post('/api/harnesses/check', this.#checkHarnesses);
    app.patch('/api/harnesses/:id', this.#updateHarness);
  }

  readonly #listHarnesses: RequestHandler = async (req, res) => {
    res.json(this.#harnessService.describe());
  };

  /** Tries every login again, and answers once each was. */
  readonly #checkHarnesses: RequestHandler = async (req, res) => {
    await this.#harnessService.check();
    res.json(this.#harnessService.describe());
  };

  /** Answers every harness: one that becomes the default takes the place of another. */
  readonly #updateHarness: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid harness id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = harnessChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid harness', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#harnessService.change(params.data.id, body.data));
  };
}
