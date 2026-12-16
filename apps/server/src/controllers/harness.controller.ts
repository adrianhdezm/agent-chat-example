import type { NextFunction, Request, Response } from 'express';

import { type Harnesses, harnessIdSchema } from '@agent-chat/protocol';

export async function listHarnesses(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { harnesses, defaultHarness } = req.app.locals.context.liveThreadRegistry.choice;
    const body: Harnesses = { harnesses: harnessIdSchema.options.map((id) => ({ id, isAvailable: harnesses.has(id) })), defaultHarness };
    res.json(body);
  } catch (err) {
    next(err);
  }
}
