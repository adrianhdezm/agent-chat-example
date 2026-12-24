import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { mcpServerChangesSchema, newMcpServerSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { McpServerService } from './mcp-server.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/** The routes of the MCP servers. */
export class McpServerController implements Controller {
  readonly #mcpServerService: McpServerService;

  constructor(mcpServerService: McpServerService) {
    this.#mcpServerService = mcpServerService;
  }

  addRoutes(app: Express): void {
    app.get('/api/mcp-servers', this.#listMcpServers);
    app.post('/api/mcp-servers', this.#createMcpServer);
    app.patch('/api/mcp-servers/:id', this.#updateMcpServer);
    app.delete('/api/mcp-servers/:id', this.#deleteMcpServer);
  }

  readonly #listMcpServers: RequestHandler = async (req, res) => {
    res.json(this.#mcpServerService.list());
  };

  readonly #createMcpServer: RequestHandler = async (req, res) => {
    const body = newMcpServerSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid MCP server', { expose: true, cause: z.flattenError(body.error) });
    }
    res.status(201).json(this.#mcpServerService.create(body.data));
  };

  readonly #updateMcpServer: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid MCP server id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = mcpServerChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid MCP server', { expose: true, cause: z.flattenError(body.error) });
    }
    res.json(this.#mcpServerService.update(params.data.id, body.data));
  };

  readonly #deleteMcpServer: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid MCP server id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#mcpServerService.delete(params.data.id);
    res.status(204).end();
  };
}
