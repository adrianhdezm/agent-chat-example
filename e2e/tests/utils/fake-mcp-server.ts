import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';

/** A tool that was called, and what the call came with. */
export interface McpCall {
  readonly tool: string;
  readonly path: string;
  readonly authorization: string | undefined;
}

export interface FakeMcpServer {
  readonly url: string;
  /** The calls so far, in order. */
  readonly calls: readonly McpCall[];
  /** How many calls of `wait` are under way. */
  readonly waiting: () => number;
  readonly close: () => void;
}

interface Message {
  readonly id?: number | string;
  readonly method: string;
  readonly params?: { readonly name?: string; readonly protocolVersion?: string };
}

/** An MCP server with two tools: `echo`, which answers at once, and `wait`, which never does. */
export async function startFakeMcpServer(): Promise<FakeMcpServer> {
  const calls: McpCall[] = [];
  const waiting = new Set<ServerResponse>();

  const answer = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    const { id, method, params } = (await json(req)) as Message;
    const say = (result: object) => {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, ...result }));
    };
    if (id === undefined) {
      res.writeHead(202).end();
      return;
    }
    switch (method) {
      case 'initialize': {
        const serverInfo = { name: 'fake', version: '1.0.0' };
        say({ result: { protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo } });
        return;
      }
      case 'tools/list': {
        const inputSchema = { type: 'object', properties: { text: { type: 'string' } } };
        say({ result: { tools: ['echo', 'wait'].map((name) => ({ name, description: `Does ${name}.`, inputSchema })) } });
        return;
      }
      case 'tools/call': {
        const tool = params?.name ?? '';
        calls.push({ tool, path: req.url ?? '', authorization: req.headers.authorization });
        if (tool === 'wait') {
          res.writeHead(200, { 'content-type': 'text/event-stream' }).write(': begun\n\n');
          waiting.add(res);
          res.once('close', () => waiting.delete(res));
          return;
        }
        say({ result: { content: [{ type: 'text', text: 'echoed' }] } });
        return;
      }
      default:
        say({ error: { code: -32601, message: 'Method not found' } });
    }
  };

  const server = createServer((req, res) => {
    answer(req, res).catch((err: unknown) => {
      res.destroy(err instanceof Error ? err : undefined);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    calls,
    waiting: () => waiting.size,
    close: () => {
      server.close();
      server.closeAllConnections();
    }
  };
}
