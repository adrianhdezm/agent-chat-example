import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from '../../../src/agent/agent.constants.ts';
import type { OpenMcpAccess } from '../../../src/harness/harness.interface.ts';
import { HarnessService } from '../../../src/harness/harness.service.ts';
import { DEFAULT_MODELS, fakeHarness, fakeHarnesses, sessionResumable, turnEnded } from '../../utils/fake-harness.ts';
import { fakeWorkspace } from '../../utils/fake-workspace.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';
import { startThreadServices } from '../../utils/thread-services.ts';

const github = { name: 'github', url: 'https://github.example.com/mcp', headers: [] };
const { claude } = BUILT_IN_AGENT_ID;

describe('thread.service: the MCP servers of a thread', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** A thread with the built-in Claude, whose first turn has ended, and the passes that were closed. */
  async function startThread({ mcpServerIds = [] }: { mcpServerIds?: 'github'[] } = {}) {
    const closed: string[] = [];
    const openMcpAccess: OpenMcpAccess = (threadId, servers) => {
      const pass = `${threadId} ${servers.map(({ name }) => name).join()}`;
      return { pass, servers: servers.map(({ name }) => ({ name, url: `http://relay/${name}` })), close: () => closed.push(pass) };
    };
    const { agents, harnesses } = fakeHarnesses(daos.db, openMcpAccess);
    const services = startThreadServices(daos, { harnessService: harnesses, workspaceService: fakeWorkspace() });
    const server = services.mcpServerService.create(github);
    services.agentService.update(claude, { mcpServerIds: mcpServerIds.map(() => server.id) });
    const { id } = services.threads.create();
    const thread = services.open(id);
    const events: ServerEvent[] = [];
    thread.subscribe((event) => events.push(event));
    const endTurn = async () => {
      const ended = events.filter(({ type }) => type === 'turn_ended').length;
      agents.at(-1)?.emit(sessionResumable('session-1'), turnEnded());
      await vi.waitFor(() => {
        expect(events.filter(({ type }) => type === 'turn_ended')).toHaveLength(ended + 1);
      });
    };
    thread.send('hi');
    await endTurn();
    return { ...services, agents, closed, endTurn, events, id, server, thread };
  }

  it('are those its agent has by its next turn, whose session goes on from what was said', async () => {
    // Arrange
    const { agents, agentService, endTurn, id, server, thread } = await startThread();

    // Act
    agentService.update(claude, { mcpServerIds: [server.id] });
    thread.send('again');
    await endTurn();
    thread.send('and again');

    // Assert
    expect(agents).toHaveLength(2);
    expect(agents[0]).toMatchObject({ mcp: undefined, isClosed: true });
    expect(agents[1]?.profile.mcpServers).toEqual([{ id: server.id, name: 'github', url: github.url }]);
    expect(agents[1]).toMatchObject({
      mcp: { pass: `${id} github`, servers: [{ name: 'github', url: 'http://relay/github' }] },
      resumedFrom: { data: { sessionId: 'session-1' } },
      sent: ['again', 'and again']
    });
  });

  it.each([
    ['another name', { name: 'code' }, 2],
    ['another address', { url: 'https://other.example.com/mcp' }, 2],
    ['other headers, which are the relay’s to send', { headers: [{ name: 'X-Team', text: 'design', tokenId: null }] }, 1]
  ])('has a new session only for what a session knows of a server: %s', async (_case, changes, sessions) => {
    const { agents, mcpServerService, server, thread } = await startThread({ mcpServerIds: ['github'] });

    mcpServerService.update(server.id, changes);
    thread.send('again');

    expect(agents).toHaveLength(sessions);
  });

  it('may be asked for as long as its agent has them', async () => {
    const { agentService, id, mcpServerService, server, threads } = await startThread({ mcpServerIds: ['github'] });

    expect(threads.hasMcpServer(id, server.id)).toBe(true);
    agentService.update(claude, { mcpServerIds: [] });
    expect(threads.hasMcpServer(id, server.id)).toBe(false);
    agentService.update(claude, { mcpServerIds: [server.id] });
    mcpServerService.delete(server.id);
    expect(threads.hasMcpServer(id, server.id)).toBe(false);
    expect(agentService.find(claude)?.mcpServerIds).toEqual([]);
  });

  it('cannot be asked with the pass of a session that has ended', async () => {
    const { closed, id, threads } = await startThread({ mcpServerIds: ['github'] });
    expect(closed).toEqual([]);

    await threads.close();

    expect(closed).toEqual([`${id} github`]);
  });

  it('cannot be asked with the pass of a session that did not start', () => {
    // Arrange
    const close = vi.fn();
    const start = () => {
      throw new Error('no such program');
    };
    const available = {
      harnesses: new Map([['claude', { ...fakeHarness().harness, start }]] as const),
      defaultHarness: 'claude',
      defaultModels: DEFAULT_MODELS
    } as const;
    const harnesses = new HarnessService(daos.db, available, () => ({ pass: '', servers: [], close }));
    const { agentService, mcpServerService, open, threads } = startThreadServices(daos, {
      harnessService: harnesses,
      workspaceService: fakeWorkspace()
    });
    agentService.update(claude, { mcpServerIds: [mcpServerService.create(github).id] });

    // Act
    open(threads.create().id).send('hi');

    // Assert
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('tells who follows the thread why one could not be asked, and nothing of a thread that is not live', async () => {
    const { events, id, threads } = await startThread({ mcpServerIds: ['github'] });
    const { id: other } = threads.create();

    threads.tellMcpServerFailed(other, 'not told');
    threads.tellMcpServerFailed(id, 'github could not be reached.');

    expect(events.filter(({ type }) => type === 'mcp_server_failed')).toEqual([
      { type: 'mcp_server_failed', threadId: id, message: 'github could not be reached.' }
    ]);
  });
});
