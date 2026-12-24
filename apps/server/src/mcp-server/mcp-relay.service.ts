import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

import { type McpServerRequest, tokenIdsOf } from '@cortex/protocol';

import { ForbiddenError } from '../platform/errors/forbidden.error.ts';
import { UnreachableError } from '../platform/errors/unreachable.error.ts';
import { sendRequest } from '../platform/lib/send-request.ts';
import { logger } from '../platform/logger.ts';
import { relayFailure } from './helpers/relay-failure.helper.ts';
import { type FilledRequest, fillRequest, passedOn, withoutSecrets } from './helpers/relayed-request.helper.ts';
import { CONNECT_TIMEOUT_MS, MAX_ERROR_BYTES, NO_ACCESS_MESSAGE, RELAY_PATH } from './mcp-server.constants.ts';
import type { McpServerService } from './mcp-server.service.ts';

/** What the relay is built with, and what the server connects it to. */
export interface McpRelayServiceOptions {
  /** Where this server is, for the agents on this machine. */
  readonly origin: string;
  readonly mcpServerService: McpServerService;
  /** Whether the agent of the thread has the MCP server now. */
  readonly hasServer: (threadId: string, mcpServerId: string) => boolean;
  /** The value of a token, or `null` when there is none that can be read. */
  readonly tokenValue: (tokenId: string) => string | null;
  /** Called when an MCP server could not be asked what the agent of a thread wanted of it, with why. */
  readonly onFailure: (threadId: string, message: string) => void;
}

/** What a session reaches its MCP servers with, until it is closed. */
export interface McpRelayAccess {
  readonly pass: string;
  readonly servers: readonly { readonly name: string; readonly url: string }[];
  readonly close: () => void;
}

/** What a session asks of an MCP server. */
export interface McpRelayRequest {
  readonly pass: string;
  readonly mcpServerId: string;
  readonly method: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: Readable;
  /** Aborted once nobody waits for the answer. */
  readonly signal: AbortSignal;
}

export interface McpRelayAnswer {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Readable;
}

/** A request on its way, or whose answer is still coming. */
interface Exchange {
  readonly pass: string;
  readonly mcpServerId: string;
  /** Where the server was as it was asked, and what it was sent. */
  readonly asked: McpServerRequest;
  readonly cut: AbortController;
}

/**
 * The one way from an agent to an MCP server. A session is given a pass, and addresses of this server in place of the real ones. Each
 * request it makes is checked against what its thread's agent has at that moment, and only then sent on, with the tokens put in: so
 * no agent ever has one, and what is changed holds from the next request on. What is under way when an agent loses a server is ended.
 *
 * Nothing here says or logs what was filled in, and no redirect is followed, as it would take the tokens along.
 */
export class McpRelayService {
  readonly #options: McpRelayServiceOptions;
  /** The thread of each pass. */
  readonly #threads = new Map<string, string>();
  readonly #exchanges = new Set<Exchange>();

  constructor(options: McpRelayServiceOptions) {
    this.#options = options;
  }

  /** Lets a session of the thread reach MCP servers. Which ones it may is asked with each request, not said here. */
  open(threadId: string, servers: readonly { readonly id: string; readonly name: string }[]): McpRelayAccess {
    const pass = randomBytes(32).toString('base64url');
    this.#threads.set(pass, threadId);
    return {
      pass,
      servers: servers.map(({ id, name }) => ({ name, url: `${this.#options.origin}${RELAY_PATH}/${id}` })),
      close: () => {
        this.#threads.delete(pass);
        this.recheck();
      }
    };
  }

  /** The thread whose session has the pass, for what this server answers itself. Throws `ForbiddenError` for one that does not count. */
  threadOf(pass: string): string {
    const threadId = this.#threads.get(pass);
    if (threadId === undefined) {
      throw new ForbiddenError(NO_ACCESS_MESSAGE);
    }
    return threadId;
  }

  /** Ends each request under way that would not be let through now, or would go elsewhere. Called when anything of that changes. */
  recheck(): void {
    const exchanges = [...this.#exchanges];
    for (const { pass, mcpServerId, asked, cut } of exchanges) {
      const allowed = this.#allowed(pass, mcpServerId);
      if (!allowed || !isDeepStrictEqual(asked, allowed.asked)) {
        cut.abort();
      }
    }
  }

  /** Throws `ForbiddenError` for a pass or a server that does not count, and `UnreachableError` when the server cannot be asked. */
  async send(request: McpRelayRequest): Promise<McpRelayAnswer> {
    const { pass, mcpServerId, method, headers } = request;
    const allowed = this.#allowed(pass, mcpServerId);
    if (!allowed) {
      throw new ForbiddenError(NO_ACCESS_MESSAGE);
    }
    const { threadId, name, asked } = allowed;
    const filled = fillRequest(asked, tokenIdsOf(asked), this.#options.tokenValue);
    if (!filled) {
      throw this.#failure(threadId, method, `${name} needs a token that cannot be read. Enter it again under Tokens.`);
    }
    const answer = await this.#ask({ pass, mcpServerId, asked, cut: new AbortController() }, filled, { ...request, threadId, name });

    const { statusCode: status = 502, headers: said } = answer;
    if (
      status < 300 &&
      relayFailure(name, { status, contentType: said['content-type'] ?? '', isInSession: true, text: '' }) === undefined
    ) {
      return { status, headers: passedOn(said, 'agent'), body: answer };
    }
    // An answer that is no success is short, and can say which address was asked: it is read whole, and what is secret taken out.
    const unread = await this.#read(answer);
    const text = withoutSecrets(unread, filled.secrets);
    const isInSession = headers['mcp-session-id'] !== undefined;
    const failure = relayFailure(name, { status, contentType: said['content-type'] ?? '', isInSession, text });
    if (failure !== undefined) {
      logger.warn({ threadId, mcpServerId, status }, 'MCP server did not answer as one');
      throw this.#failure(threadId, method, failure);
    }
    return { status, headers: passedOn(said, 'agent'), body: Readable.from([text]) };
  }

  /** Sends the request on, which `recheck` can end from then on until its answer has ended. */
  async #ask(
    exchange: Exchange,
    { url, headers: ownHeaders }: FilledRequest,
    { threadId, name, mcpServerId, method, headers, body, signal }: McpRelayRequest & { readonly threadId: string; readonly name: string }
  ): Promise<IncomingMessage> {
    this.#exchanges.add(exchange);
    try {
      const answer = await sendRequest(url, {
        method,
        // As it comes, so that what it says can be read here when it fails. The server's own headers are last: they are what it asked for.
        headers: { 'user-agent': 'cortex', ...passedOn(headers, 'server'), 'accept-encoding': 'identity', ...ownHeaders },
        body,
        signal: AbortSignal.any([exchange.cut.signal, signal]),
        connectTimeoutMs: CONNECT_TIMEOUT_MS
      });
      answer.once('close', () => this.#exchanges.delete(exchange));
      return answer;
    } catch (err) {
      this.#exchanges.delete(exchange);
      if (exchange.cut.signal.aborted) {
        throw new ForbiddenError(NO_ACCESS_MESSAGE);
      }
      if (signal.aborted) {
        throw new UnreachableError('Nobody waits for the answer');
      }
      // By its code alone: what else an error says can have the address in it.
      const code = err instanceof Error && 'code' in err ? err.code : undefined;
      logger.warn({ threadId, mcpServerId, code }, 'MCP server not reached');
      throw this.#failure(threadId, method, `${name} could not be reached. Check that it is up.`);
    }
  }

  /**
   * What to throw when a server could not be asked. The thread is told only of what its agent wanted: a client also listens, with a
   * `GET` a server need not offer, and says when it leaves.
   */
  #failure(threadId: string, method: string, message: string): UnreachableError {
    if (method === 'POST') {
      this.#options.onFailure(threadId, message);
    }
    return new UnreachableError(message);
  }

  /** The thread the pass is for and what its agent's server is now, or nothing when the one is no pass or the other not the agent's. */
  #allowed(pass: string, mcpServerId: string) {
    const threadId = this.#threads.get(pass);
    const server = this.#options.mcpServerService.find(mcpServerId);
    if (threadId === undefined || !server || !this.#options.hasServer(threadId, mcpServerId)) {
      return undefined;
    }
    const { name, url, headers } = server;
    return { threadId, name, asked: { url, headers } };
  }

  /** The text of an answer; nothing when it is too long, as cut anywhere it could end in a part of a secret, or when it breaks off. */
  async #read(answer: Readable): Promise<string> {
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of answer) {
        const bytes = z.instanceof(Buffer).parse(chunk);
        size += bytes.length;
        if (size > MAX_ERROR_BYTES) {
          return '';
        }
        chunks.push(bytes);
      }
    } catch {
      return '';
    }
    return Buffer.concat(chunks).toString('utf8');
  }
}
