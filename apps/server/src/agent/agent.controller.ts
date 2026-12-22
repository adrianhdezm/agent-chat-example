import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newAgentSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { AgentService } from './agent.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });
const changesSchema = newAgentSchema.partial();

/** The routes of the agents. */
export class AgentController implements Controller {
  readonly #agentService: AgentService;

  constructor(agentService: AgentService) {
    this.#agentService = agentService;
  }

  addRoutes(app: Express): void {
    app.get('/api/agents', this.#listAgents);
    app.post('/api/agents', this.#createAgent);
    app.patch('/api/agents/:id', this.#updateAgent);
    app.delete('/api/agents/:id', this.#deleteAgent);
  }

  readonly #listAgents: RequestHandler = async (req, res) => {
    res.json(this.#agentService.list());
  };

  readonly #createAgent: RequestHandler = async (req, res) => {
    const body = newAgentSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(this.#agentService.create(body.data));
  };

  readonly #updateAgent: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = changesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#agentService.update(params.data.id, body.data));
  };

  readonly #deleteAgent: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#agentService.delete(params.data.id);
    res.status(204).end();
  };
}
