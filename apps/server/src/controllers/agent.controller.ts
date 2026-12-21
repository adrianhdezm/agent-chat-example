import type { Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newAgentSchema } from '@cortex/protocol';

const paramsSchema = z.strictObject({ id: z.uuid() });
const changesSchema = newAgentSchema.partial();

export async function listAgents(req: Request, res: Response): Promise<void> {
  res.json(req.app.locals.context.agentService.list());
}

export async function createAgent(req: Request, res: Response): Promise<void> {
  const body = newAgentSchema.safeParse(req.body);
  if (!body.success) {
    throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
  }
  res.status(201).json(req.app.locals.context.agentService.create(body.data));
}

export async function updateAgent(req: Request, res: Response): Promise<void> {
  const params = paramsSchema.safeParse(req.params);
  if (!params.success) {
    throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(params.error) });
  }
  const body = changesSchema.safeParse(req.body);
  if (!body.success) {
    throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
  }
  res.json(req.app.locals.context.agentService.update(params.data.id, body.data));
}

export async function deleteAgent(req: Request, res: Response): Promise<void> {
  const params = paramsSchema.safeParse(req.params);
  if (!params.success) {
    throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(params.error) });
  }
  req.app.locals.context.agentService.delete(params.data.id);
  res.status(204).end();
}
