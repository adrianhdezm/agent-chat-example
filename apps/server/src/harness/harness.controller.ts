import type { Express, RequestHandler } from 'express';

import { type Harnesses, harnessIdSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { HarnessService } from './harness.service.ts';

/** The route that says which harnesses this server can run, and the model of each. */
export class HarnessController implements Controller {
  readonly #harnessService: HarnessService;

  constructor(harnessService: HarnessService) {
    this.#harnessService = harnessService;
  }

  addRoutes(app: Express): void {
    app.get('/api/harnesses', this.#listHarnesses);
  }

  readonly #listHarnesses: RequestHandler = async (req, res) => {
    const harnesses = harnessIdSchema.options.map((id) => ({
      id,
      isAvailable: this.#harnessService.has(id),
      defaultModel: this.#harnessService.defaultModel(id)
    }));
    const body: Harnesses = { harnesses, defaultHarness: this.#harnessService.defaultHarness };
    res.json(body);
  };
}
