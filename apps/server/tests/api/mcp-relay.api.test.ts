import { once } from 'node:events';
import { type IncomingMessage, type RequestListener, type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../src/agent/agent.constants.ts';
import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const { claude } = BUILT_IN_AGENT_ID;
/** One that an address has to have encoded. */
const VALUE = 'sec/ret?&{value}%$&';

interface Asked extends Pick<IncomingMessage, 'method' | 'url' | 'headers'> {
  readonly body: string;
}

const answering =
  (status: number, headers: Record<string, string>, body = ''): RequestListener =>
  (_req, res) => {
    res.writeHead(status, headers).end(body);
  };
const json = { 'content-type': 'application/json' };

describe('mcp-relay API', () => {
  let server: TestServer;
  let upstream: Server;
  let upstreamUrl: string;
  /** What the MCP server was asked, and what it answers next. */
  let asked: Asked[];
  let answer: RequestListener;
  beforeEach(async () => {
    server = await startTestServer();
    asked = [];
    answer = answering(200, json, '{"jsonrpc":"2.0"}');
    upstream = createServer((req, res) => {
      void (async () => {
        const { method, url, headers } = req;
        asked.push({ method, url, headers, body: await text(req) });
        answer(req, res);
      })();
    }).listen(0, '127.0.0.1');
    await once(upstream, 'listening');
    upstreamUrl = `http://127.0.0.1:${String((upstream.address() as AddressInfo).port)}`;
  });
  afterEach(async () => {
    upstream.closeAllConnections();
    upstream.close();
    await server.close();
  });

  /** A thread whose agent, the built-in Claude, has an MCP server and is on a turn, and what asks that server as its session does. */
  async function startSession() {
    const { services, agents, baseUrl } = server;
    const token = services.accessTokenService.create({ name: 'work', value: VALUE });
    const mcpServer = services.mcpServerService.create({
      name: 'github',
      url: `${upstreamUrl}/{${token.id}}/mcp?key={${token.id}}`,
      headers: [
        { name: 'Authorization', text: 'Bearer', tokenId: token.id },
        { name: 'X-Team', text: 'design', tokenId: null }
      ]
    });
    services.agentService.update(claude, { mcpServerIds: [mcpServer.id] });
    const { id: threadId } = services.threads.create();
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId });
    await vi.waitFor(() => {
      expect(client.ofType('subscribed')).toHaveLength(1);
    });
    services.threads.send(threadId, { content: 'hi', commandId: crypto.randomUUID() });
    const pass = agents.at(-1)?.mcp?.pass ?? '';
    const ask = ({ headers, ...init }: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {}) =>
      fetch(`${baseUrl}/mcp/${mcpServer.id}`, {
        method: 'POST',
        body: '{"jsonrpc":"2.0","id":1}',
        ...init,
        headers: { ...json, authorization: `Bearer ${pass}`, ...headers }
      });
    const told = () => client.ofType('mcp_server_failed').map(({ message }) => message);
    return { ...services, agents, ask, mcpServer, threadId, token, told };
  }

  it('sends a request on as it came, with the tokens put in and nothing of the session’s own login', async () => {
    // Arrange
    const { ask, agents, mcpServer } = await startSession();
    // Longer than any other route takes, and with a number that a parser would change.
    const body = `{"id":12345678901234567890,"text":"${'x'.repeat(500_000)}"}`;
    answer = answering(200, { ...json, 'mcp-session-id': 's1', 'set-cookie': 'a=b', 'www-authenticate': 'Bearer' }, '{"ok":true}');

    // Act
    const response = await ask({ body, headers: { 'mcp-protocol-version': '2025-11-25', cookie: 'c=d', 'x-other': 'e' } });

    // Assert
    expect(agents[0]?.mcp?.servers).toEqual([{ name: 'github', url: `/mcp/${mcpServer.id}` }]);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"ok":true}');
    expect(response.headers.get('mcp-session-id')).toBe('s1');
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(response.headers.has('www-authenticate')).toBe(false);
    const encoded = encodeURIComponent(VALUE);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      method: 'POST',
      url: `/${encoded}/mcp?key=${encoded}`,
      headers: {
        authorization: `Bearer ${VALUE}`,
        'x-team': 'design',
        'mcp-protocol-version': '2025-11-25',
        'content-type': json['content-type']
      }
    });
    expect(asked[0]?.body).toBe(body);
    expect(asked[0]?.headers).not.toHaveProperty('cookie');
    expect(asked[0]?.headers).not.toHaveProperty('x-other');
  });

  it('refuses a pass that is none, one of a session that has ended, and a server the agent does not have', async () => {
    // Arrange
    const { ask, mcpServerService, threads, threadId, agents } = await startSession();
    const other = mcpServerService.create({ name: 'other', url: `${upstreamUrl}/other`, headers: [] });
    const pass = agents[0]?.mcp?.pass ?? '';

    // Act and assert
    const refusals = [
      await ask({ headers: { authorization: 'Bearer nonsense' } }),
      await ask({ headers: { authorization: '' } }),
      await fetch(`${server.baseUrl}/mcp/${other.id}`, { headers: { authorization: `Bearer ${pass}` } })
    ];
    expect(refusals.map(({ status }) => status)).toEqual([403, 403, 403]);
    expect((await fetch(`${server.baseUrl}/mcp/1`)).status).toBe(400);
    threads.delete(threadId);
    expect((await ask()).status).toBe(403);
    expect(asked).toEqual([]);
  });

  describe('a call under way', () => {
    /** One whose answer has begun, and does not end. */
    async function startCall() {
      const session = await startSession();
      answer = (_req, res) => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(': begun\n\n');
      };
      const response = await session.ask();
      const reader = (response.body ?? new ReadableStream()).pipeThrough(new TextDecoderStream()).getReader();
      const begun = await reader.read();
      expect(begun.value).toBe(': begun\n\n');
      const outcome = { is: 'open' };
      void reader.read().then(
        () => (outcome.is = 'ended'),
        () => (outcome.is = 'cut')
      );
      return { ...session, outcome };
    }
    type Call = Awaited<ReturnType<typeof startCall>>;

    it.each([
      ['its agent loses the server', ({ agentService }: Call) => agentService.update(claude, { mcpServerIds: [] })],
      [
        'the server is deleted',
        ({ mcpServerService, mcpServer }: Call): void => {
          mcpServerService.delete(mcpServer.id);
        }
      ],
      [
        'the token in its header alone is taken from it',
        ({ mcpServerService, mcpServer }: Call) => mcpServerService.update(mcpServer.id, { headers: [] })
      ],
      [
        'the server is somewhere else',
        ({ mcpServerService, mcpServer }: Call) => mcpServerService.update(mcpServer.id, { url: `${upstreamUrl}/b` })
      ],
      [
        'the thread is deleted',
        ({ threads, threadId }: Call): void => {
          threads.delete(threadId);
        }
      ]
    ])('is ended at once when %s', async (_case, change) => {
      const call = await startCall();

      change(call);

      await vi.waitFor(() => {
        expect(call.outcome.is).toBe('cut');
      });
    });

    it('goes on when the token is replaced or the server renamed, and the next one has the new token', async () => {
      // Arrange
      const { accessTokenService, ask, mcpServer, mcpServerService, outcome, token } = await startCall();
      answer = answering(200, json, '{}');

      // Act
      accessTokenService.update(token.id, { value: 'new-value' });
      mcpServerService.update(mcpServer.id, { name: 'code' });
      const next = await ask();

      // Assert
      expect(next.status).toBe(200);
      expect(asked[1]?.headers.authorization).toBe('Bearer new-value');
      expect(asked[1]?.url).toBe('/new-value/mcp?key=new-value');
      expect(outcome.is).toBe('open');
    });

    it('is ended at the server when the session no longer waits', async () => {
      const { ask } = await startSession();
      const gone = new AbortController();
      const closed = vi.fn();
      answer = (_req, res) => {
        res.once('close', closed);
        gone.abort();
      };

      await expect(ask({ signal: gone.signal })).rejects.toThrow();

      await vi.waitFor(() => {
        expect(closed).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('a server that does not answer as it should', () => {
    it.each<[string, RequestListener, RegExp]>([
      ['redirects', (_req, res) => res.writeHead(307, { location: '/elsewhere' }).end(), /^github has moved to another address/],
      ['refuses the login', answering(401, { 'www-authenticate': 'Bearer' }, VALUE), /^github refused the request \(401\)/],
      [
        'cannot read the login',
        answering(400, { 'content-type': 'text/plain' }, 'bad request: Authorization header is badly formatted'),
        /^github refused the request \(400\)/
      ],
      ['fails', answering(500, {}, VALUE), /^github failed \(500\)/],
      ['is no MCP server', answering(200, { 'content-type': 'text/html' }, VALUE), /^github did not answer as an MCP server does \(200\)/],
      ['is not at that address', answering(404, {}, VALUE), /^github did not answer as an MCP server does \(404\)/],
      ['hangs up', (_req, res) => res.destroy(), /^github could not be reached/]
    ])('is an error that says why, to the agent and in the thread: one that %s', async (_case, listener, message) => {
      const { ask, told } = await startSession();
      answer = listener;

      const response = await ask();

      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ status: 'error', message: expect.stringMatching(message) as string });
      await vi.waitFor(() => {
        expect(told()).toEqual([expect.stringMatching(message)]);
      });
      // Nothing was asked of where it redirects to.
      expect(asked).toHaveLength(1);
    });

    it('is asked nothing when a token of it cannot be read', async () => {
      const { ask, token, told } = await startSession();
      server.daos.accessTokenDao.update({ id: token.id, name: 'work', sealedValue: 'broken' });

      const response = await ask();

      expect(response.status).toBe(502);
      expect(asked).toEqual([]);
      await vi.waitFor(() => {
        expect(told()).toEqual(['github needs a token that cannot be read. Enter it again under Tokens.']);
      });
    });

    it('tells the agent what it says no with, without the tokens in it, and the thread nothing', async () => {
      const { ask, told } = await startSession();
      answer = answering(400, json, `{"jsonrpc":"2.0","at":"/${encodeURIComponent(VALUE)}/mcp","api_key":"${VALUE}"}`);

      const response = await ask();

      expect(response.status).toBe(400);
      expect(await response.text()).toBe('{"jsonrpc":"2.0","at":"/[token]/mcp","api_key":"[token]"}');
      expect(told()).toEqual([]);
    });

    it('lets the agent know that its session there is over, and that there is nothing to listen to', async () => {
      const { ask, told } = await startSession();
      answer = answering(404, {});
      const over = await ask({ headers: { 'mcp-session-id': 's1' } });
      answer = answering(405, {});
      const silent = await ask({ method: 'GET', body: null });

      expect([over.status, silent.status]).toEqual([404, 405]);
      expect(told()).toEqual([]);
    });
  });
});
