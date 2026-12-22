import type { Express, RequestHandler } from 'express';

import { type Harnesses, harnessIdSchema } from '@cortex/protocol';

import type { Controller } from '../platform/http/controller.interface.ts';
import type { HarnessChoice } from './harness.interface.ts';

/** The route that says which harnesses this server can run. */
export class HarnessController implements Controller {
  readonly #choice: HarnessChoice;

  constructor(choice: HarnessChoice) {
    this.#choice = choice;
  }

  addRoutes(app: Express): void {
    app.get('/api/harnesses', this.#listHarnesses);
  }

  readonly #listHarnesses: RequestHandler = async (req, res) => {
    const { harnesses, defaultHarness } = this.#choice;
    const body: Harnesses = { harnesses: harnessIdSchema.options.map((id) => ({ id, isAvailable: harnesses.has(id) })), defaultHarness };
    res.json(body);
  };
}
