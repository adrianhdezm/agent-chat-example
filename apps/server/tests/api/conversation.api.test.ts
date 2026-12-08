import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { conversationSchema } from '@agent-chat/shared';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('conversation API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('creates a conversation without a body, then lists, reads and deletes it', async () => {
    const created = await fetch(`${server.baseUrl}/api/conversations`, { method: 'POST' });
    expect(created.status).toBe(201);
    const conversation = conversationSchema.parse(await created.json());
    expect(conversation.title).toBe('New Conversation');

    expect(await (await fetch(`${server.baseUrl}/api/conversations`)).json()).toEqual([conversation]);
    expect(await (await fetch(`${server.baseUrl}/api/conversations/${conversation.id}`)).json()).toEqual(conversation);
    expect(await (await fetch(`${server.baseUrl}/api/conversations/${conversation.id}/messages`)).json()).toEqual([]);

    expect((await fetch(`${server.baseUrl}/api/conversations/${conversation.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await (await fetch(`${server.baseUrl}/api/conversations`)).json()).toEqual([]);
  });

  it.each([
    ['GET', `/api/conversations/${UNKNOWN_ID}`, 404, 'Conversation not found'],
    ['GET', `/api/conversations/${UNKNOWN_ID}/messages`, 404, 'Conversation not found'],
    ['DELETE', `/api/conversations/${UNKNOWN_ID}`, 404, 'Conversation not found'],
    ['GET', '/api/conversations/1', 400, 'Invalid conversation id'],
    ['GET', '/api/nothing', 404, 'Not Found: GET /api/nothing']
  ])('answers %s %s with %i in the standard error body', async (method, path, status, message) => {
    const response = await fetch(`${server.baseUrl}${path}`, { method });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it.each([
    ['an unknown field', '{"name":"x"}'],
    ['malformed JSON', '{']
  ])('answers 400 to a conversation with %s', async (_case, body) => {
    const response = await fetch(`${server.baseUrl}/api/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ status: 'error' });
  });

  it('refuses a page from another site', async () => {
    const response = await fetch(`${server.baseUrl}/api/conversations`, { method: 'POST', headers: { Origin: 'https://evil.example' } });

    expect(response.status).toBe(403);
    expect(server.store.listConversations()).toEqual([]);
  });
});
