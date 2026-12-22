import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { newAgentSchema } from '@cortex/protocol';

import type { AgentService } from './agent.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });
const changesSchema = newAgentSchema.partial();

const listAgents =
  (agents: AgentService): RequestHandler =>
  async (req, res) => {
    res.json(agents.list());
  };

const createAgent =
  (agents: AgentService): RequestHandler =>
  async (req, res) => {
    const body = newAgentSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(agents.create(body.data));
  };

const updateAgent =
  (agents: AgentService): RequestHandler =>
  async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = changesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid agent', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(agents.update(params.data.id, body.data));
  };

const deleteAgent =
  (agents: AgentService): RequestHandler =>
  async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid agent id', { expose: true, cause: z.flattenError(params.error) });
    }
    agents.delete(params.data.id);
    res.status(204).end();
  };

/** Adds the routes of the agents to the app. */
export function addAgentRoutes(app: Express, agents: AgentService): void {
  app.get('/api/agents', listAgents(agents));
  app.post('/api/agents', createAgent(agents));
  app.patch('/api/agents/:id', updateAgent(agents));
  app.delete('/api/agents/:id', deleteAgent(agents));
}
