import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { harnessesSchema, threadSchema } from '@cortex/protocol';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('harness API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  const change = (id: string, body: unknown) =>
    fetch(`${server.baseUrl}/api/harnesses/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  it('lists the harnesses, which this server can run, and the one new threads run on', async () => {
    const response = await fetch(`${server.baseUrl}/api/harnesses`);

    expect(harnessesSchema.parse(await response.json())).toEqual({
      harnesses: [
        { id: 'claude', isAvailable: true, defaultModel: 'claude-opus-5-5' },
        { id: 'codex', isAvailable: true, defaultModel: 'gpt-6.1-sol' }
      ],
      defaultHarness: 'claude'
    });
  });

  it('has threads run on the defaults that are picked: a new one on the harness, and one that names no model on the model', async () => {
    // Arrange
    const create = async () => {
      const response = await fetch(`${server.baseUrl}/api/threads`, { method: 'POST' });
      return threadSchema.parse(await response.json());
    };
    const before = await create();

    // Act
    const answers = [await change('codex', { isDefault: true }), await change('claude', { defaultModel: 'claude-opus-5-6' })];

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(harnessesSchema.parse(await answers[1]?.json()).defaultHarness).toBe('codex');
    expect(await create()).toMatchObject({ agent: { harness: 'codex' }, model: 'gpt-6.1-sol' });
    const { threads } = server.services;
    expect(threads.get(before.id)).toMatchObject({ agent: { harness: 'claude' }, model: 'claude-opus-5-6' });
    threads.send(before.id, { content: 'hi', commandId: crypto.randomUUID() });
    expect(server.agents[0]?.profile.model).toBe('claude-opus-5-6');
  });

  it.each([
    ['400 to a harness there is not', 'gemini', { isDefault: true }, 400],
    ['400 to a model there is not', 'claude', { defaultModel: 'claude-x' }, 400],
    ['400 to an unknown field', 'claude', { isAvailable: true }, 400],
    ['409 to a model of another harness', 'codex', { defaultModel: 'claude-opus-5-6' }, 409]
  ])('answers %s', async (_case, id, body, status) => {
    const response = await change(id, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ status: 'error' });
  });
});
