import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newProjectSchema, projectChangesSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { ProjectService } from './project.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/** The routes of the projects. */
export class ProjectController implements Controller {
  readonly #projectService: ProjectService;

  constructor(projectService: ProjectService) {
    this.#projectService = projectService;
  }

  addRoutes(app: Express): void {
    app.get('/api/projects', this.#listProjects);
    app.post('/api/projects', this.#createProject);
    app.patch('/api/projects/:id', this.#updateProject);
    app.delete('/api/projects/:id', this.#deleteProject);
  }

  readonly #listProjects: RequestHandler = async (req, res) => {
    res.json(this.#projectService.list());
  };

  readonly #createProject: RequestHandler = async (req, res) => {
    const body = newProjectSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid project', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(this.#projectService.create(body.data));
  };

  readonly #updateProject: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid project id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = projectChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid project', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#projectService.rename(params.data.id, body.data.name));
  };

  readonly #deleteProject: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid project id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#projectService.delete(params.data.id);
    res.status(204).end();
  };
}
