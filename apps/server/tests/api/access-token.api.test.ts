import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accessTokenSchema, mcpServerSchema } from '@cortex/protocol';

import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';
const github = { name: 'github', value: 'known-secret' };

describe('access-token API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const listText = async () => (await send('GET', '/access-tokens')).text();

  it('creates and changes a token, tells every client each time, and never answers with its value', async () => {
    const client = await TestClient.connect(server.wsUrl);
    const toldTimes = (count: number) =>
      vi.waitFor(() => {
        expect(client.ofType('access_tokens_changed')).toHaveLength(count);
      });

    const created = await send('POST', '/access-tokens', github);
    expect(created.status).toBe(201);
    const createdText = await created.text();
    const { id } = accessTokenSchema.parse(JSON.parse(createdText));
    await toldTimes(1);

    const changed = await send('PATCH', `/access-tokens/${id}`, { name: 'code', value: 'known-other' });
    expect(changed.status).toBe(200);
    const changedText = await changed.text();
    expect(accessTokenSchema.parse(JSON.parse(changedText))).toMatchObject({ id, name: 'code', isReadable: true });
    await toldTimes(2);

    const listed = await listText();
    expect(JSON.parse(listed)).toMatchObject([{ id, name: 'code' }]);
    expect(createdText + changedText + listed).not.toContain('known-');
  });

  it('deletes a token with the headers that include it, and tells every client of both', async () => {
    // Arrange
    const { id: tokenId } = accessTokenSchema.parse(await (await send('POST', '/access-tokens', github)).json());
    const team = { name: 'X-Team', text: 'design', tokenId: null };
    await send('POST', '/mcp-servers', {
      name: 'github',
      url: 'https://github.example.com/mcp',
      headers: [{ name: 'Authorization', text: 'Bearer', tokenId }, team]
    });
    const client = await TestClient.connect(server.wsUrl);

    // Act
    const response = await send('DELETE', `/access-tokens/${tokenId}`);

    // Assert
    expect(response.status).toBe(204);
    expect(await listText()).toBe('[]');
    const servers = mcpServerSchema.array().parse(await (await send('GET', '/mcp-servers')).json());
    expect(servers.map(({ headers }) => headers)).toEqual([[team]]);
    await vi.waitFor(() => {
      expect(client.ofType('access_tokens_changed')).toHaveLength(1);
      expect(client.ofType('mcp_servers_changed')).toHaveLength(1);
    });
  });

  it('keeps a token that is in the address of a server, and says which', async () => {
    const { id: tokenId } = accessTokenSchema.parse(await (await send('POST', '/access-tokens', github)).json());
    await send('POST', '/mcp-servers', { name: 'search', url: `https://search.example.com/{${tokenId}}/mcp`, headers: [] });

    const response = await send('DELETE', `/access-tokens/${tokenId}`);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining('address of search') as string });
    expect(JSON.parse(await listText())).toMatchObject([{ id: tokenId }]);
  });

  it('repeats nothing of a body that is no JSON', async () => {
    const response = await fetch(`${server.baseUrl}/api/access-tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"value":known-secret}'
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ status: 'error', message: 'The body is not valid JSON' });
  });

  it.each([
    { what: 'a name that is taken', method: 'POST', body: github, status: 409, message: /named github$/ },
    { what: 'a change to one there is not', method: 'PATCH', id: UNKNOWN_ID, body: {}, status: 404, message: 'Token not found' },
    { what: 'deleting one there is not', method: 'DELETE', id: UNKNOWN_ID, status: 404, message: 'Token not found' },
    { what: 'an id that is none', method: 'DELETE', id: '1', status: 400, message: 'Invalid token id' },
    { what: 'a change with an id that is none', method: 'PATCH', id: '1', body: {}, status: 400, message: 'Invalid token id' },
    {
      what: 'a value with a word before it, without repeating it',
      method: 'POST',
      body: { name: 'other', value: 'Bearer known-secret' },
      status: 400,
      message: /^Invalid token$/
    },
    { what: 'an unknown field', method: 'PATCH', id: UNKNOWN_ID, body: { url: 'a' }, status: 400, message: /^Invalid token$/ }
  ])('refuses $what', async ({ method, id, body, status, message }) => {
    await send('POST', '/access-tokens', github);

    const response = await send(method, `/access-tokens${id === undefined ? '' : `/${id}`}`, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message: expect.stringMatching(message) as string });
    expect(JSON.parse(await listText())).toMatchObject([{ name: 'github' }]);
  });
});
