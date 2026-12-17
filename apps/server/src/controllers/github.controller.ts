import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { repositoryNameSchema } from '@cortex/protocol';

const paramsSchema = z.strictObject({ owner: z.string(), name: z.string() });

export async function getGitHubStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const status = await req.app.locals.context.gitHub.status();
    res.json(status);
  } catch (err) {
    next(err);
  }
}

export async function getGitHubRepository(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { owner, name } = paramsSchema.parse(req.params);
    const fullName = repositoryNameSchema.safeParse(`${owner}/${name}`);
    if (!fullName.success) {
      throw createError(400, 'Invalid repository', { expose: true, cause: z.flattenError(fullName.error) });
    }
    const repository = await req.app.locals.context.gitHub.repository(fullName.data);
    if (!repository) {
      throw createError(404, `${fullName.data} is not on GitHub, or the account of gh may not see it`, { expose: true });
    }
    res.json(repository);
  } catch (err) {
    next(err);
  }
}
