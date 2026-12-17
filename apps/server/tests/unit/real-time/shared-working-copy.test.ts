import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import { LiveThreadRegistry } from '../../../src/real-time/live-thread-registry.ts';
import { type FakeAgentSession, fakeChoice, sessionResumable, turnEnded } from '../../utils/fake-agent.ts';
import { FakePlaces } from '../../utils/fake-places.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const app = { fullName: 'me/app', folder: 'app', mainBranch: 'main' };

describe('threads that share a working copy', () => {
  let daos: TestDb;
  let places: FakePlaces;
  let registry: LiveThreadRegistry;
  let agents: FakeAgentSession[];
  let environmentId: string;
  let reviewerId: string;
  beforeEach(() => {
    daos = createTestDb();
    places = new FakePlaces();
    const fake = fakeChoice();
    agents = fake.agents;
    registry = new LiveThreadRegistry(daos, fake.choice, places.for(daos));
    environmentId = daos.environmentDao.create({ name: 'Shop', folder: 'shop', repositories: [app] }).id;
    reviewerId = daos.agentDao.create({ name: 'Reviewer', harness: 'codex', model: null, instructions: 'Review.', canWrite: false }).id;
  });
  afterEach(() => {
    daos.close();
  });

  /** A thread that a client follows, with what it was told since. */
  function newThread(besideThreadId?: string) {
    const { id } = registry.create({ besideThreadId });
    const live = registry.open(id);
    if (!live) {
      throw new Error('no thread');
    }
    const events: ServerEvent[] = [];
    live.subscribe((event) => events.push(event));
    const row = () => daos.threadDao.get({ id });
    const waits = () => events.flatMap((event) => (event.type === 'waiting_changed' ? [event.waitingFor] : []));
    const ofType = (type: ServerEvent['type']) => events.filter((event) => event.type === type);
    return { id, live, events, row, waits, ofType };
  }

  /** A thread whose agent has begun on a branch of its own. */
  async function newWriter(branch = 'feat/one') {
    const writer = newThread();
    places.branch = branch;
    writer.live.send('write', { environmentId });
    const count = agents.length;
    await vi.waitFor(() => {
      expect(agents).toHaveLength(count + 1);
    });
    const agent = agents[count];
    if (!agent) {
      throw new Error('no agent');
    }
    const workingCopyId = writer.row()?.workingCopyId ?? '';
    // The fake copies set the branch they start on: the agent has gone to its own since.
    daos.workingCopyDao.update({ id: workingCopyId, branch });
    return { ...writer, agent, workingCopyId };
  }

  it('puts a thread on a branch that is open already in the same files, after the turn of who writes there', async () => {
    // Arrange
    const writer = await newWriter();
    const reviewer = newThread();

    // Act
    reviewer.live.send('review', { agentId: reviewerId, environmentId, branch: 'feat/one' });

    // Assert
    expect(places.copied).toHaveLength(1);
    expect(reviewer.row()?.workingCopyId).toBe(writer.workingCopyId);
    expect(reviewer.live.status).toBe('working');
    expect(reviewer.waits()).toEqual([[writer.id]]);
    expect(agents).toHaveLength(1);

    writer.agent.emit(turnEnded());
    await vi.waitFor(() => {
      expect(agents).toHaveLength(2);
    });
    expect(reviewer.waits()).toEqual([[writer.id], []]);
    expect(agents[1]).toMatchObject({ harness: 'codex', sent: ['review'] });
  });

  it('starts an agent that cannot change files in a folder of its own, and says where they are', async () => {
    const writer = await newWriter();
    writer.agent.emit(turnEnded());
    const reviewer = newThread(writer.id);

    await vi.waitFor(() => {
      expect(writer.live.status).not.toBe('working');
    });
    reviewer.live.send('review', { agentId: reviewerId });

    const files = `/workspace/shop/copies/${writer.workingCopyId}`;
    expect(agents[1]?.place).toMatchObject({ cwd: `/workspace/shop/notes/${reviewer.id}`, files });
    expect(agents[1]?.profile).toMatchObject({ canWrite: false });
    expect(agents[1]?.profile.instructions).toContain(`they are in ${files}`);
    expect(writer.agent.place).toMatchObject({ cwd: files, files });
  });

  it('lets two that only read work at once, and who writes wait for both', async () => {
    const writer = await newWriter();
    writer.agent.emit(turnEnded());
    await vi.waitFor(() => {
      expect(writer.live.status).not.toBe('working');
    });
    const [one, two] = [newThread(writer.id), newThread(writer.id)];

    one.live.send('review', { agentId: reviewerId });
    two.live.send('review too', { agentId: reviewerId });
    writer.live.send('more');

    expect(agents).toHaveLength(3);
    expect(writer.waits()).toEqual([[one.id, two.id]]);
    expect(writer.agent.sent).toEqual(['write']);
    agents[1]?.emit(turnEnded());
    agents[2]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(writer.agent.sent).toEqual(['write', 'more']);
    });
  });

  it('can be stopped while it waits, and its message goes to the agent with the next one', async () => {
    // Arrange
    const writer = await newWriter();
    const other = newThread(writer.id);
    other.live.send('one');

    // Act
    await other.live.stop();

    // Assert
    expect(other.live.status).not.toBe('working');
    expect(other.ofType('turn_ended')).toMatchObject([{ outcome: 'stopped' }]);
    writer.agent.emit(turnEnded());
    await vi.waitFor(() => {
      expect(writer.live.status).not.toBe('working');
    });
    expect(agents).toHaveLength(1);
    other.live.send('two');
    expect(agents[1]?.sent).toEqual(['one\n\ntwo']);
  });

  it('tells who opens a thread whom it waits for', async () => {
    const writer = await newWriter();
    const other = newThread(writer.id);
    other.live.send('one');
    const events: ServerEvent[] = [];

    other.live.subscribe((event) => events.push(event));

    expect(events[0]).toMatchObject({ type: 'subscribed', isWorking: true, waitingFor: [writer.id] });
  });

  it('has others wait for a turn an agent began unasked, and keeps a message that waits when its own agent did', async () => {
    // Arrange
    const writer = await newWriter();
    writer.agent.emit(sessionResumable('s1'), turnEnded());
    const other = newThread(writer.id);
    await vi.waitFor(() => {
      expect(writer.live.status).not.toBe('working');
    });

    // Act: a command the writer left running has ended.
    writer.agent.emit({ type: 'turn_started' });
    await vi.waitFor(() => {
      expect(writer.live.status).toBe('working');
    });
    other.live.send('one');
    expect(other.waits()).toEqual([[writer.id]]);
    writer.agent.emit(turnEnded());

    // Assert
    await vi.waitFor(() => {
      expect(agents[1]?.sent).toEqual(['one']);
    });
    writer.live.send('three');
    writer.agent.emit({ type: 'text', text: 'Also...' }, turnEnded());
    await vi.waitFor(() => {
      expect(writer.ofType('turn_ended')).toHaveLength(3);
    });
    expect(writer.live.status).toBe('working');
    agents[1]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(writer.agent.sent).toEqual(['write', 'three']);
    });
  });

  it('lets the next one in when a thread is deleted, and keeps the files until the last one is', async () => {
    const writer = await newWriter();
    const other = newThread(writer.id);
    other.live.send('one', { agentId: reviewerId });

    registry.delete(writer.id);

    expect(agents[1]?.sent).toEqual(['one']);
    expect(places.removed).toEqual([]);
    registry.delete(other.id);
    await vi.waitFor(() => {
      expect(places.removed).toEqual([`/workspace/shop/copies/${writer.workingCopyId}`, `/workspace/shop/notes/${other.id}`]);
    });
  });

  it('gives a thread on a main branch, and one that names none, files of its own', async () => {
    const writer = await newWriter('main');
    const other = newThread();

    other.live.send('hi', { environmentId, branch: 'main' });

    expect(other.row()?.workingCopyId).toBeNull();
    expect(writer.workingCopyId).not.toBe('');
    other.live.close();
  });

  it('keeps a thread beside another where it is', async () => {
    const writer = await newWriter();
    const other = newThread(writer.id);

    const refused = 'This thread shares the files of another one. Start a new one to work elsewhere.';
    expect(other.live.send('hi', { branch: 'feat/two' })).toBe(refused);
    expect(other.live.send('hi', { environmentId: crypto.randomUUID() })).toBe(refused);
    const described = daos.threadDao.listAll().map((thread) => registry.describe(thread));
    expect(described.find(({ id }) => id === other.id)).toMatchObject({
      environment: { name: 'Shop' },
      branch: 'feat/one',
      workingCopyId: writer.workingCopyId
    });
  });

  it('still cannot change files once its agent was deleted, and the built-in one goes on', async () => {
    const writer = await newWriter();
    const other = newThread(writer.id);
    other.live.send('one', { agentId: reviewerId });

    registry.moveToBuiltIn(reviewerId);

    expect(other.row()).toMatchObject({ agentName: 'Codex', canWrite: false });
  });
});
