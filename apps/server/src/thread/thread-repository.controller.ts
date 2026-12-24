import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { pushPullRequestSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { PullRequestService } from './pull-request.service.ts';
import type { ThreadService } from './thread.service.ts';

const threadParamsSchema = z.strictObject({ id: z.uuid() });
const paramsSchema = threadParamsSchema.extend({ pullRequestId: z.uuid() });

/** The routes of what a thread did in its repositories: what it changed, and the pull requests its agent proposes, which are listed with that. */
export class ThreadRepositoryController implements Controller {
  readonly #threadService: ThreadService;
  readonly #pullRequestService: PullRequestService;

  constructor(threadService: ThreadService, pullRequestService: PullRequestService) {
    this.#threadService = threadService;
    this.#pullRequestService = pullRequestService;
  }

  addRoutes(app: Express): void {
    app.get('/api/threads/:id/diff', this.#diffThread);
    app.post('/api/threads/:id/pull-requests/:pullRequestId/push', this.#pushPullRequest);
    app.delete('/api/threads/:id/pull-requests/:pullRequestId', this.#dismissPullRequest);
  }

  readonly #diffThread: RequestHandler = async (req, res) => {
    const params = threadParamsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { id } = this.#threadService.get(params.data.id);
    const diffs = await this.#pullRequestService.diffOf(id);
    res.json(diffs);
  };

  readonly #pushPullRequest: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid pull request id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = pushPullRequestSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid commit', { expose: true, cause: z.flattenError(body.error) });
    }
    await this.#pullRequestService.push(params.data.id, params.data.pullRequestId, body.data.commit);
    res.status(204).end();
  };

  readonly #dismissPullRequest: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid pull request id', { expose: true, cause: z.flattenError(params.error) });
    }
    await this.#pullRequestService.dismiss(params.data.id, params.data.pullRequestId);
    res.status(204).end();
  };
}
