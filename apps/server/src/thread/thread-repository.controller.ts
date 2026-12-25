import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { pushPullRequestSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { PullRequestService } from './pull-request.service.ts';
import type { ThreadService } from './thread.service.ts';
import type { WorktreeService } from './worktree.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/** The routes of what a thread did in its repositories: what it changed, and the pull requests of that. */
export class ThreadRepositoryController implements Controller {
  readonly #threadService: ThreadService;
  readonly #worktreeService: WorktreeService;
  readonly #pullRequestService: PullRequestService;

  constructor(threadService: ThreadService, worktreeService: WorktreeService, pullRequestService: PullRequestService) {
    this.#threadService = threadService;
    this.#worktreeService = worktreeService;
    this.#pullRequestService = pullRequestService;
  }

  addRoutes(app: Express): void {
    app.get('/api/threads/:id/diff', this.#diffThread);
    app.get('/api/threads/:id/pull-requests', this.#listPullRequests);
    app.post('/api/threads/:id/pull-requests', this.#pushPullRequest);
  }

  readonly #diffThread: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { id } = this.#threadService.get(params.data.id);
    const diffs = await this.#worktreeService.diffOf(id);
    res.json(diffs);
  };

  readonly #listPullRequests: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { id } = this.#threadService.get(params.data.id);
    const pullRequests = await this.#pullRequestService.listOf(id);
    res.json(pullRequests);
  };

  readonly #pushPullRequest: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = pushPullRequestSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid pull request', { expose: true, cause: z.flattenError(body.error) });
    }
    await this.#pullRequestService.push(params.data.id, body.data);
    res.status(204).end();
  };
}
