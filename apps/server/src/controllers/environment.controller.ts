import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newEnvironmentSchema } from '@cortex/protocol';

import { toEnvironment } from '../helpers/environment-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';

export async function listEnvironments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(req.app.locals.context.environmentDao.listAll().map(toEnvironment));
  } catch (err) {
    next(err);
  }
}

export async function createEnvironment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = newEnvironmentSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid environment', { expose: true, cause: z.flattenError(body.error) });
    }
    const created = req.app.locals.context.environmentRegistry.create(body.data);
    res.status(201).json(toEnvironment(created));
  } catch (err) {
    next(err instanceof ConflictError ? createError(409, err.message, { expose: true, cause: err }) : err);
  }
}
