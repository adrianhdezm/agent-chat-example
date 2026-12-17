import type { NextFunction, Request, Response } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { GITHUB_HOST, gitHubHostSchema, repositoryNameSchema } from '@cortex/protocol';

const paramsSchema = z.strictObject({ owner: z.string(), name: z.string() });
const querySchema = z.object({ host: gitHubHostSchema });

/** Which GitHub a request is about. */
function hostOf({ query }: Request): string {
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) {
    throw createError(400, 'Invalid host', { expose: true, cause: z.flattenError(parsed.error) });
  }
  return parsed.data.host;
}

export async function getGitHubStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const status = await req.app.locals.context.gitHub.status(hostOf(req));
    res.json(status);
  } catch (err) {
    next(err);
  }
}

export async function getGitHubRepository(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { owner, name } = paramsSchema.parse(req.params);
    const host = hostOf(req);
    const fullName = repositoryNameSchema.safeParse(`${host}/${owner}/${name}`);
    if (!fullName.success) {
      throw createError(400, 'Invalid repository', { expose: true, cause: z.flattenError(fullName.error) });
    }
    const repository = await req.app.locals.context.gitHub.repository(fullName.data);
    if (!repository) {
      throw createError(
        404,
        `${fullName.data} is not ${host === GITHUB_HOST ? 'on GitHub' : 'there'}, or the account of gh may not see it`,
        { expose: true }
      );
    }
    res.json(repository);
  } catch (err) {
    next(err);
  }
}
