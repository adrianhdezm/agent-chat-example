import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newAgentSchema } from '@cortex/protocol';

import { toAgent } from '../helpers/agent-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });
const changesSchema = newAgentSchema.partial();

function parseId(params: unknown): string {
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) {
    throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(parsed.error) });
  }
  return parsed.data.id;
}

function toHttpError(err: unknown): unknown {
  if (err instanceof NotFoundError) {
    return createError(404, 'Agent not found', { expose: true, cause: err });
  }
  return err instanceof ConflictError ? createError(409, err.message, { expose: true, cause: err }) : err;
}

export async function listAgents(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(req.app.locals.context.agentDao.listAll().map(toAgent));
  } catch (err) {
    next(err);
  }
}

export async function createAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = newAgentSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
    }
    const created = req.app.locals.context.agentService.create(body.data);
    res.status(201).json(toAgent(created));
  } catch (err) {
    next(toHttpError(err));
  }
}

export async function updateAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseId(req.params);
    const body = changesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
    }
    const updated = req.app.locals.context.agentService.update(id, body.data);
    res.json(toAgent(updated));
  } catch (err) {
    next(toHttpError(err));
  }
}

export async function deleteAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    req.app.locals.context.agentService.delete(parseId(req.params));
    res.status(204).end();
  } catch (err) {
    next(toHttpError(err));
  }
}
