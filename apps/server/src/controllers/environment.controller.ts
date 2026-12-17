import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { environmentChangesSchema, newEnvironmentSchema } from '@cortex/protocol';

import { toEnvironment } from '../helpers/environment-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

function parseId(params: unknown): string {
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) {
    throw createError(400, 'Invalid environment id', { expose: true, cause: z.flattenError(parsed.error) });
  }
  return parsed.data.id;
}

function toHttpError(err: unknown): unknown {
  if (err instanceof NotFoundError) {
    return createError(404, 'Environment not found', { expose: true, cause: err });
  }
  return err instanceof ConflictError ? createError(409, err.message, { expose: true, cause: err }) : err;
}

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
    const created = await req.app.locals.context.environmentRegistry.create(body.data);
    res.status(201).json(toEnvironment(created));
  } catch (err) {
    next(toHttpError(err));
  }
}

export async function updateEnvironment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseId(req.params);
    const body = environmentChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid environment', { expose: true, cause: z.flattenError(body.error) });
    }
    const updated = await req.app.locals.context.environmentRegistry.update(id, body.data);
    res.json(toEnvironment(updated));
  } catch (err) {
    next(toHttpError(err));
  }
}

/** Tries the setup again. It goes on after this has answered. */
export async function setUpEnvironment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(202).json(toEnvironment(req.app.locals.context.environmentRegistry.setUp(parseId(req.params))));
  } catch (err) {
    next(toHttpError(err));
  }
}

/** The branches a thread in the environment can start on, of all its repositories. */
export async function listBranches(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { environmentDao, gitHub } = req.app.locals.context;
    const environment = environmentDao.get({ id: parseId(req.params) });
    if (!environment) {
      throw createError(404, 'Environment not found', { expose: true });
    }
    const branches = await Promise.all(
      environment.repositories.map(async ({ fullName, mainBranch }) => {
        const names = await gitHub.branches(fullName);
        return names.filter((name) => name !== mainBranch);
      })
    );
    res.json([...new Set(branches.flat())].toSorted());
  } catch (err) {
    next(err);
  }
}
