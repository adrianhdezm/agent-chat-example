import express, { type Express, type RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import type { McpRelayService } from '../mcp-server/mcp-relay.service.ts';
import { RELAY_PATH } from '../mcp-server/mcp-server.constants.ts';
import { AppError } from '../platform/errors/app.error.ts';
import { logger } from '../platform/logger.ts';
import type { Controller } from '../platform/transport/http/controller.interface.ts';
import { MAX_BODY_BYTES } from '../platform/transport/transport.constants.ts';
import { COMMIT_TOOL_TEXT, GIT_TOOLS, MCP_VERSIONS, UNKNOWN_METHOD_CODE } from './thread.constants.ts';
import type { ThreadService } from './thread.service.ts';

/** A message of the Model Context Protocol, as a client sends one. One without an id wants no answer. */
const messageSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional()
});

const commitSchema = z.strictObject({
  repository: z.string().describe('The name of its folder in yours'),
  message: z
    .string()
    .trim()
    .min(1)
    .max(20_000)
    .describe('The message of the commit: a subject, and a body after an empty line when it needs one'),
  files: z
    .array(z.string().min(1))
    .min(1)
    .optional()
    .describe('The files and folders to commit, by their paths from the top of the repository. All that is changed when left out.')
});

const callSchema = z.object({ name: z.literal('commit'), arguments: commitSchema });

/**
 * The MCP server that Cortex itself is to an agent: what a thread's agent can have done in its repositories, where its sandbox lets it
 * write nothing. The pass of its session says which thread it is, so an agent can name no other. It keeps nothing between requests, so
 * each is answered at once, and there is nothing to listen to.
 */
export class GitToolsController implements Controller {
  readonly #threadService: ThreadService;
  readonly #mcpRelayService: McpRelayService;

  constructor(threadService: ThreadService, mcpRelayService: McpRelayService) {
    this.#threadService = threadService;
    this.#mcpRelayService = mcpRelayService;
  }

  addRoutes(app: Express): void {
    const address = `${RELAY_PATH}/${GIT_TOOLS.id}`;
    app.post(address, express.json({ limit: MAX_BODY_BYTES }), this.#answerMessage);
    app.all(address, this.#refuseMethod);
  }

  readonly #refuseMethod: RequestHandler = async (_req, res) => {
    res.set('Allow', 'POST');
    throw createError(405, 'Only messages are answered here', { expose: true });
  };

  readonly #answerMessage: RequestHandler = async (req, res) => {
    const threadId = this.#mcpRelayService.threadOf(req.headers.authorization?.replace(/^Bearer /i, '') ?? '');
    const message = messageSchema.safeParse(req.body);
    if (!message.success) {
      throw createError(400, 'Invalid message', { expose: true, cause: z.flattenError(message.error) });
    }
    const { id, method, params = {} } = message.data;
    if (id === undefined) {
      res.status(202).end();
      return;
    }
    const result = await this.#resultOf(threadId, method, params);
    const answer = result ? { result } : { error: { code: UNKNOWN_METHOD_CODE, message: `There is no ${method} here` } };
    res.json({ jsonrpc: '2.0', id, ...answer });
  };

  /** What a method gives, or nothing when there is no such method. */
  async #resultOf(threadId: string, method: string, params: Readonly<Record<string, unknown>>): Promise<object | undefined> {
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: MCP_VERSIONS.find((version) => version === params.protocolVersion) ?? MCP_VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: GIT_TOOLS.name, version: '1.0.0' }
        };
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: [{ name: 'commit', description: COMMIT_TOOL_TEXT, inputSchema: z.toJSONSchema(commitSchema, { io: 'input' }) }] };
      case 'tools/call':
        return this.#call(threadId, params);
      default:
        return undefined;
    }
  }

  /** Does what a call asks. What goes wrong is for the agent to read, so that it can put it right or tell the user. */
  async #call(threadId: string, params: Readonly<Record<string, unknown>>): Promise<object> {
    const call = callSchema.safeParse(params);
    if (!call.success) {
      return { content: [{ type: 'text', text: z.prettifyError(call.error) }], isError: true };
    }
    const { repository, message, files } = call.data.arguments;
    try {
      const { id, fileCount } = await this.#threadService.commit(threadId, { repository, message, files });
      const text = `Committed ${String(fileCount)} ${fileCount === 1 ? 'file' : 'files'} in ${repository} as ${id.slice(0, 10)}. Nothing is pushed.`;
      return { content: [{ type: 'text', text }], isError: false };
    } catch (err) {
      if (!(err instanceof AppError)) {
        throw err;
      }
      logger.warn({ err, threadId, repository }, 'not committed');
      return { content: [{ type: 'text', text: `Not committed: ${err.clientMessage}` }], isError: true };
    }
  }
}
