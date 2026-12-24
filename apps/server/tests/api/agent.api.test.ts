import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { agentSchema, skillSchema, threadSchema } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from '../../src/agent/agent.constants.ts';
import { turnEnded } from '../utils/fake-harness.ts';
import { TestClient } from '../utils/test-client.ts';
import { seedThread } from '../utils/test-db.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

const writer = {
  name: 'Writer',
  harness: 'codex',
  model: 'gpt-6.2-sol',
  effort: null,
  instructions: 'Write release notes.',
  skillIds: [] as string[],
  mcpServerIds: [] as string[]
} as const;

describe('agent API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api/agents${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const names = async () => {
    const response = await send('GET', '');
    return agentSchema
      .array()
      .parse(await response.json())
      .map(({ name }) => name);
  };

  it('creates, changes and deletes an agent, and tells every client each time', async () => {
    // Arrange
    const client = await TestClient.connect(server.wsUrl);
    const toldTimes = (count: number) =>
      vi.waitFor(() => {
        expect(client.ofType('agents_changed')).toHaveLength(count);
      });

    // Act and assert
    const created = await send('POST', '', { ...writer, name: '  Writer ' });
    expect(created.status).toBe(201);
    const agent = agentSchema.parse(await created.json());
    expect(agent).toMatchObject({ ...writer, isBuiltIn: false });
    expect(await names()).toEqual(['Claude', 'Codex', 'Writer']);
    await toldTimes(1);

    const changed = await send('PATCH', `/${agent.id}`, { name: 'writer', model: null });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ name: 'writer', model: null, effort: null, instructions: writer.instructions });
    await toldTimes(2);

    expect((await send('DELETE', `/${agent.id}`)).status).toBe(204);
    expect(await names()).toEqual(['Claude', 'Codex']);
    await toldTimes(3);
  });

  it.each([
    ['harness', { harness: 'claude' }, 'Claude has no model gpt-6.2-sol'],
    ['model', { model: 'claude-opus-5-6' }, 'Codex has no model claude-opus-5-6']
  ])('refuses a change of only the %s that leaves the agent with a model of the other harness', async (_case, changes, message) => {
    const created = await send('POST', '', writer);
    const { id } = agentSchema.parse(await created.json());

    const response = await send('PATCH', `/${id}`, changes);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it('gives an agent whose saved model is no longer there the default, also when what it runs on changes', async () => {
    const { id } = server.daos.agentDao.create({ ...writer, model: 'gpt-x' });

    const listed = agentSchema.array().parse(await (await send('GET', '')).json());
    const changed = await send('PATCH', `/${id}`, { harness: 'claude' });

    expect(listed.find((agent) => agent.id === id)?.model).toBeNull();
    expect(changed.status).toBe(200);
    expect(agentSchema.parse(await changed.json())).toMatchObject({ harness: 'claude', model: null });
  });

  it('puts a thread of a deleted agent with the built-in one once its turn has ended, and tells every client', async () => {
    // Arrange
    const created = await send('POST', '', writer);
    const { id } = agentSchema.parse(await created.json());
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId });
    client.send({ type: 'send', threadId, content: 'hi', agentId: id });
    await vi.waitFor(() => {
      expect(client.ofType('turn_started')).toHaveLength(1);
    });
    const agentOf = async () => {
      const response = await fetch(`${server.baseUrl}/api/threads`);
      return threadSchema
        .array()
        .parse(await response.json())
        .find(({ id }) => id === threadId)?.agent;
    };

    // Act
    await send('DELETE', `/${id}`);
    const agentDuring = await agentOf();
    const toldBefore = client.ofType('threads_changed').length;
    server.agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(client.ofType('threads_changed').length).toBeGreaterThan(toldBefore);
    });

    // Assert
    expect(agentDuring).toEqual({ id, name: 'Writer', harness: 'codex' });
    expect(await agentOf()).toEqual({ id: BUILT_IN_AGENT_ID.codex, name: 'Codex', harness: 'codex' });
  });

  it.each([
    {
      what: 'a name that is taken, in any case',
      method: 'POST',
      body: { ...writer, name: 'claude' },
      status: 409,
      message: /named Claude$/
    },
    {
      what: 'a change to a built-in one',
      method: 'PATCH',
      id: BUILT_IN_AGENT_ID.claude,
      body: { name: 'Me' },
      status: 409,
      message: /built in/
    },
    { what: 'deleting a built-in one', method: 'DELETE', id: BUILT_IN_AGENT_ID.codex, status: 409, message: /built in/ },
    {
      what: 'a change to one there is not',
      method: 'PATCH',
      id: UNKNOWN_ID,
      body: { name: 'Me' },
      status: 404,
      message: 'Agent not found'
    },
    { what: 'deleting one there is not', method: 'DELETE', id: UNKNOWN_ID, status: 404, message: 'Agent not found' },
    { what: 'an id that is none', method: 'DELETE', id: '1', status: 400, message: 'Invalid agent id' },
    { what: 'an agent without a name', method: 'POST', body: { ...writer, name: ' ' }, status: 400, message: 'Invalid agent' },
    { what: 'a model there is not', method: 'POST', body: { ...writer, model: 'gpt-x' }, status: 400, message: 'Invalid agent' },
    {
      what: 'a model of the other harness',
      method: 'POST',
      body: { ...writer, model: 'claude-opus-5-6' },
      status: 400,
      message: 'Invalid agent'
    },
    { what: 'an unknown field', method: 'PATCH', id: UNKNOWN_ID, body: { isBuiltIn: true }, status: 400, message: 'Invalid agent' }
  ])('refuses $what', async ({ method, id, body, status, message }) => {
    const path = id === undefined ? '' : `/${id}`;
    const response = await send(method, path, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message: expect.stringMatching(message) as string });
    expect(await names()).toEqual(['Claude', 'Codex']);
  });

  describe('the skills of an agent', () => {
    const createSkill = async (name: string): Promise<string> => {
      const body = { name, description: 'Writes release notes.', instructions: 'Group them.', files: [], invocableBy: 'anyone' };
      const response = await fetch(`${server.baseUrl}/api/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return skillSchema.parse(await response.json()).id;
    };

    it('are given to an agent as it is made, changed for a built-in one, and gone from both once a skill is deleted', async () => {
      // Arrange
      const [notes, review] = [await createSkill('release-notes'), await createSkill('code-review')];
      const client = await TestClient.connect(server.wsUrl);

      // Act and assert
      const created = await send('POST', '', { ...writer, skillIds: [notes, review] });
      const { id } = agentSchema.parse(await created.json());
      const builtIn = await send('PATCH', `/${BUILT_IN_AGENT_ID.claude}`, { skillIds: [review] });
      expect(builtIn.status).toBe(200);
      expect(agentSchema.parse(await builtIn.json())).toMatchObject({ name: 'Claude', isBuiltIn: true, skillIds: [review] });

      const told = client.ofType('agents_changed').length;
      await fetch(`${server.baseUrl}/api/skills/${review}`, { method: 'DELETE' });
      const agents = agentSchema.array().parse(await (await send('GET', '')).json());
      expect(agents.find((agent) => agent.id === id)?.skillIds).toEqual([notes]);
      expect(agents.find((agent) => agent.id === BUILT_IN_AGENT_ID.claude)?.skillIds).toEqual([]);
      await vi.waitFor(() => {
        expect(client.ofType('agents_changed').length).toBeGreaterThan(told);
      });
    });

    it.each([
      { what: 'a skill there is not', body: { skillIds: [UNKNOWN_ID] }, status: 409, message: /skills is gone/ },
      { what: 'an MCP server there is not', body: { mcpServerIds: [UNKNOWN_ID] }, status: 409, message: /MCP servers is gone/ },
      { what: 'a skill whose id is none', body: { skillIds: ['notes'] }, status: 400, message: 'Invalid agent' }
    ])('refuses $what', async ({ body, status, message }) => {
      const response = await send('PATCH', `/${BUILT_IN_AGENT_ID.codex}`, body);

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ status: 'error', message: expect.stringMatching(message) as string });
    });
  });
});
