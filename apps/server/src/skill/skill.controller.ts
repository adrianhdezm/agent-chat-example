import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newSkillSchema, skillChangesSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { SkillService } from './skill.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/** The routes of the skills. */
export class SkillController implements Controller {
  readonly #skillService: SkillService;

  constructor(skillService: SkillService) {
    this.#skillService = skillService;
  }

  addRoutes(app: Express): void {
    app.get('/api/skills', this.#listSkills);
    app.post('/api/skills', this.#createSkill);
    app.patch('/api/skills/:id', this.#updateSkill);
    app.delete('/api/skills/:id', this.#deleteSkill);
    app.get('/api/skills/:id/versions', this.#listSkillVersions);
  }

  readonly #listSkills: RequestHandler = async (req, res) => {
    res.json(this.#skillService.list());
  };

  readonly #createSkill: RequestHandler = async (req, res) => {
    const body = newSkillSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid skill', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(this.#skillService.create(body.data));
  };

  readonly #updateSkill: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid skill id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = skillChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid skill', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#skillService.update(params.data.id, body.data));
  };

  readonly #deleteSkill: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid skill id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#skillService.delete(params.data.id);
    res.status(204).end();
  };

  readonly #listSkillVersions: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid skill id', { expose: true, cause: z.flattenError(params.error) });
    }
    res.json(this.#skillService.versions(params.data.id));
  };
}
