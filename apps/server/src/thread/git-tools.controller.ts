import express, { type Express, type RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import type { McpRelayService } from '../mcp-server/mcp-relay.service.ts';
import { RELAY_PATH } from '../mcp-server/mcp-server.constants.ts';
import { AppError } from '../platform/errors/app.error.ts';
import { logger } from '../platform/logger.ts';
import type { Controller } from '../platform/transport/http/controller.interface.ts';
import { MAX_BODY_BYTES } from '../platform/transport/transport.constants.ts';
import { pullRequestsText } from './helpers/pull-requests-text.helper.ts';
import type { PullRequestService } from './pull-request.service.ts';
import {
  COMMIT_TOOL_TEXT,
  GIT_TOOLS,
  MCP_VERSIONS,
  PULL_REQUESTS_TOOL_TEXT,
  PULL_REQUEST_TOOL_TEXT,
  UNKNOWN_METHOD_CODE
} from './thread.constants.ts';
import type { WorktreeService } from './worktree.service.ts';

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

const pullRequestSchema = z.strictObject({
  repository: z.string().describe('The name of its folder in yours'),
  title: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .regex(/^[^\r\n]+$/)
    .describe('The title, in one line'),
  body: z.string().trim().max(60_000).describe('The description, in markdown: what it changes and why')
});

const nothingSchema = z.strictObject({});

const callSchema = z.discriminatedUnion('name', [
  z.object({ name: z.literal('commit'), arguments: commitSchema }),
  z.object({ name: z.literal('propose_pull_request'), arguments: pullRequestSchema }),
  z.object({ name: z.literal('pull_requests'), arguments: nothingSchema.default({}) })
]);

/**
 * The MCP server that Cortex itself is to an agent: what a thread's agent can have done in its repositories, where its sandbox lets it
 * write nothing. The pass of its session says which thread it is, so an agent can name no other. It keeps nothing between requests, so
 * each is answered at once, and there is nothing to listen to.
 */
export class GitToolsController implements Controller {
  readonly #worktreeService: WorktreeService;
  readonly #pullRequestService: PullRequestService;
  readonly #mcpRelayService: McpRelayService;

  constructor(worktreeService: WorktreeService, pullRequestService: PullRequestService, mcpRelayService: McpRelayService) {
    this.#worktreeService = worktreeService;
    this.#pullRequestService = pullRequestService;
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
        return {
          tools: [
            { name: 'commit', description: COMMIT_TOOL_TEXT, inputSchema: z.toJSONSchema(commitSchema, { io: 'input' }) },
            {
              name: 'propose_pull_request',
              description: PULL_REQUEST_TOOL_TEXT,
              inputSchema: z.toJSONSchema(pullRequestSchema, { io: 'input' })
            },
            { name: 'pull_requests', description: PULL_REQUESTS_TOOL_TEXT, inputSchema: z.toJSONSchema(nothingSchema, { io: 'input' }) }
          ]
        };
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
    try {
      const text = await this.#textOf(threadId, call.data);
      return { content: [{ type: 'text', text }], isError: false };
    } catch (err) {
      if (!(err instanceof AppError)) {
        throw err;
      }
      logger.warn({ err, threadId, tool: call.data.name }, 'tool not done');
      return { content: [{ type: 'text', text: `Not done: ${err.clientMessage}` }], isError: true };
    }
  }

  /** Does it, and says what came of it. */
  async #textOf(threadId: string, call: z.infer<typeof callSchema>): Promise<string> {
    switch (call.name) {
      case 'commit':
        return this.#commit(threadId, call.arguments);
      case 'propose_pull_request':
        return this.#propose(threadId, call.arguments);
      case 'pull_requests': {
        const pullRequests = await this.#pullRequestService.listOf(threadId);
        return pullRequestsText(pullRequests);
      }
    }
  }

  async #commit(threadId: string, { repository, message, files }: z.infer<typeof commitSchema>): Promise<string> {
    const { id, fileCount } = await this.#worktreeService.commit(threadId, { repository, message, files });
    return `Committed ${String(fileCount)} ${fileCount === 1 ? 'file' : 'files'} in ${repository} as ${id.slice(0, 10)}. This commit is not pushed.`;
  }

  async #propose(threadId: string, proposal: z.infer<typeof pullRequestSchema>): Promise<string> {
    const { githubName, base } = await this.#pullRequestService.propose(threadId, proposal);
    return `Proposed for ${base} of ${githubName}. The proposal pushes and opens nothing: the user does that with the button for pull requests at the top of the thread.`;
  }
}
