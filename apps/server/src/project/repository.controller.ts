import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newRepositorySchema, repositoryChangesSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { RepositoryService } from './repository.service.ts';

const projectParamsSchema = z.strictObject({ id: z.uuid() });
const paramsSchema = projectParamsSchema.extend({ repositoryId: z.uuid() });

/** The routes of the repositories a project is connected to. They are listed with the project. */
export class RepositoryController implements Controller {
  readonly #repositoryService: RepositoryService;

  constructor(repositoryService: RepositoryService) {
    this.#repositoryService = repositoryService;
  }

  addRoutes(app: Express): void {
    app.post('/api/projects/:id/repositories', this.#connectRepository);
    app.patch('/api/projects/:id/repositories/:repositoryId', this.#updateRepository);
    app.post('/api/projects/:id/repositories/:repositoryId/retry', this.#retryRepository);
    app.delete('/api/projects/:id/repositories/:repositoryId', this.#disconnectRepository);
  }

  readonly #connectRepository: RequestHandler = async (req, res) => {
    const params = projectParamsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid project id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = newRepositorySchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid repository', { expose: true, cause: z.flattenError(body.error) });
    }
    const connected = await this.#repositoryService.connect(params.data.id, body.data);
    res.status(201).json(connected);
  };

  readonly #updateRepository: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid repository id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = repositoryChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid repository', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#repositoryService.update(params.data.id, params.data.repositoryId, body.data));
  };

  readonly #retryRepository: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid repository id', { expose: true, cause: z.flattenError(params.error) });
    }
    res.json(this.#repositoryService.retry(params.data.id, params.data.repositoryId));
  };

  readonly #disconnectRepository: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid repository id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#repositoryService.disconnect(params.data.id, params.data.repositoryId);
    res.status(204).end();
  };
}
