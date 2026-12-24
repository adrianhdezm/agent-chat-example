import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { pipeline } from 'node:stream';
import { z } from 'zod';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { McpRelayService } from './mcp-relay.service.ts';
import { RELAY_PATH } from './mcp-server.constants.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/**
 * Where the agents' sessions reach their MCP servers, each as if it were that server. The body goes on as it comes, so the routes are
 * mounted before the parser. The three methods are those of the protocol.
 */
export class McpRelayController implements Controller {
  readonly #mcpRelayService: McpRelayService;

  constructor(mcpRelayService: McpRelayService) {
    this.#mcpRelayService = mcpRelayService;
  }

  addRoutes(app: Express): void {
    app.post(`${RELAY_PATH}/:id`, this.#relayRequest);
    app.get(`${RELAY_PATH}/:id`, this.#relayRequest);
    app.delete(`${RELAY_PATH}/:id`, this.#relayRequest);
  }

  readonly #relayRequest: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid MCP server id', { expose: true, cause: z.flattenError(params.error) });
    }
    const gone = new AbortController();
    res.once('close', () => {
      gone.abort();
    });
    const answer = await this.#mcpRelayService.send({
      pass: req.headers.authorization?.replace(/^Bearer /i, '') ?? '',
      mcpServerId: params.data.id,
      method: req.method,
      headers: req.headers,
      body: req,
      signal: gone.signal
    });
    res.status(answer.status).set(answer.headers);
    // Before anything else is said, which can take minutes.
    res.flushHeaders();
    pipeline(answer.body, res, () => {
      // Either end closes the other, which is all there is to do: the agent sees a call that was cut short.
    });
  };
}
