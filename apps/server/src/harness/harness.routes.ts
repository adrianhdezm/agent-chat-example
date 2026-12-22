import type { Express, RequestHandler } from 'express';

import { type Harnesses, harnessIdSchema } from '@cortex/protocol';

import type { HarnessChoice } from './harness.ts';

const listHarnesses =
  (choice: HarnessChoice): RequestHandler =>
  async (req, res) => {
    const { harnesses, defaultHarness } = choice;
    const body: Harnesses = { harnesses: harnessIdSchema.options.map((id) => ({ id, isAvailable: harnesses.has(id) })), defaultHarness };
    res.json(body);
  };

/** Adds the route that says which harnesses this server can run. */
export function addHarnessRoutes(app: Express, choice: HarnessChoice): void {
  app.get('/api/harnesses', listHarnesses(choice));
}
