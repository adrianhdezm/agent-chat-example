import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mcpServerSchema } from '@cortex/protocol';

import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';
const github = { name: 'github', url: 'https://github.example.com/mcp', headers: [{ name: 'X-Team', text: 'design', tokenId: null }] };

describe('mcp-server API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api/mcp-servers${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const list = async () => {
    const response = await send('GET', '');
    return mcpServerSchema.array().parse(await response.json());
  };

  it('creates, changes and deletes a server, and tells every client each time', async () => {
    // Arrange
    const client = await TestClient.connect(server.wsUrl);
    const toldTimes = (count: number) =>
      vi.waitFor(() => {
        expect(client.ofType('mcp_servers_changed')).toHaveLength(count);
      });

    // Act and assert
    const created = await send('POST', '', { ...github, url: 'HTTPS://GitHub.example.com/mcp' });
    expect(created.status).toBe(201);
    const { id } = mcpServerSchema.parse(await created.json());
    expect(await list()).toMatchObject([{ id, ...github }]);
    await toldTimes(1);

    const changed = await send('PATCH', `/${id}`, { name: 'code', headers: [] });
    expect(changed.status).toBe(200);
    expect(mcpServerSchema.parse(await changed.json())).toMatchObject({ name: 'code', url: github.url, headers: [] });
    await toldTimes(2);

    expect((await send('DELETE', `/${id}`)).status).toBe(204);
    expect(await list()).toEqual([]);
    await toldTimes(3);
  });

  it.each([
    { what: 'a name that is taken', method: 'POST', body: github, status: 409, message: /named github$/ },
    { what: 'a change to one there is not', method: 'PATCH', id: UNKNOWN_ID, body: {}, status: 404, message: 'MCP server not found' },
    { what: 'deleting one there is not', method: 'DELETE', id: UNKNOWN_ID, status: 404, message: 'MCP server not found' },
    { what: 'an id that is none', method: 'DELETE', id: '1', status: 400, message: 'Invalid MCP server id' },
    { what: 'a change with an id that is none', method: 'PATCH', id: '1', body: {}, status: 400, message: 'Invalid MCP server id' },
    {
      what: 'a key that is typed as text',
      method: 'POST',
      body: { ...github, name: 'other', headers: [{ name: 'X-Api-Key', text: 'known-secret', tokenId: null }] },
      status: 400,
      message: /^Invalid MCP server$/
    },
    {
      what: 'a header with a token there is not',
      method: 'POST',
      body: { ...github, name: 'other', headers: [{ name: 'X-Api-Key', text: '', tokenId: UNKNOWN_ID }] },
      status: 409,
      message: /token/
    },
    {
      what: 'an address without encryption',
      method: 'POST',
      body: { ...github, name: 'other', url: 'http://github.example.com/mcp' },
      status: 400,
      message: /^Invalid MCP server$/
    },
    {
      what: 'a server that says nothing of its headers',
      method: 'POST',
      body: { name: 'other', url: github.url },
      status: 400,
      message: /^Invalid/
    },
    { what: 'an unknown field', method: 'PATCH', id: UNKNOWN_ID, body: { token: 'a' }, status: 400, message: /^Invalid MCP server$/ }
  ])('refuses $what', async ({ method, id, body, status, message }) => {
    await send('POST', '', github);
    const path = id === undefined ? '' : `/${id}`;

    const response = await send(method, path, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message: expect.stringMatching(message) as string });
    expect(await list()).toMatchObject([{ name: 'github' }]);
  });
});
