import type { Request, Response } from 'express';

import { type Harnesses, harnessIdSchema } from '@cortex/protocol';

export async function listHarnesses(req: Request, res: Response): Promise<void> {
  const { harnesses, defaultHarness } = req.app.locals.context.harnesses;
  const body: Harnesses = { harnesses: harnessIdSchema.options.map((id) => ({ id, isAvailable: harnesses.has(id) })), defaultHarness };
  res.json(body);
}
