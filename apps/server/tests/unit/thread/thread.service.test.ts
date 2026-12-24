import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from '../../../src/agent/agent.constants.ts';
import { NotFoundError } from '../../../src/platform/errors/not-found.error.ts';
import { fakeHarnesses, sessionResumable, turnEnded } from '../../utils/fake-harness.ts';
import { fakeWorkspace } from '../../utils/fake-workspace.ts';
import { type TestDb, createTestDb, seedThread } from '../../utils/test-db.ts';
import { type TestThread, startThreadServices } from '../../utils/thread-services.ts';

describe('thread.service', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** A server that starts on the database the last one left. */
  function startServer() {
    const { agents, harnesses } = fakeHarnesses();
    const { agentService, skillService, threads, open, close } = startThreadServices(daos, harnesses, fakeWorkspace());
    const statusOf = (id: string) => threads.get(id).status;
    const closeAll = () => void close();
    return { agents, agentService, skillService, threads, open, closeAll, close, statusOf };
  }

  /** What a client that opens the thread is told first. */
  function opened(thread: TestThread): ServerEvent | undefined {
    const events: ServerEvent[] = [];
    thread.subscribe((event) => events.push(event));
    return events[0];
  }

  it('keeps a thread whose agent finished unseen as finished after a restart, until someone opens it', async () => {
    // Arrange
    const before = startServer();
    const { id } = before.threads.create();
    before.open(id).send('hi');
    before.agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(before.statusOf(id)).toBe('finished');
    });
    before.closeAll();

    // Act
    const after = startServer();

    // Assert
    expect(after.statusOf(id)).toBe('finished');
    opened(after.open(id));
    expect(after.statusOf(id)).toBe('waiting');
  });

  it('ends a turn the server stopped in as interrupted, after the message it was on, and the thread as unseen', () => {
    // Arrange
    const before = startServer();
    const { id } = before.threads.create();
    before.open(id).send('hi');
    expect(before.statusOf(id)).toBe('working');
    before.closeAll();

    // Act
    const after = startServer();

    // Assert
    const [message] = daos.threadMessageDao.listByThread({ threadId: id });
    expect(after.statusOf(id)).toBe('finished');
    expect(opened(after.open(id))).toMatchObject({
      type: 'subscribed',
      isWorking: false,
      messages: [{ role: 'user', content: 'hi' }],
      turns: [{ outcome: 'interrupted', seq: (message?.seq ?? 0) + 1 }]
    });
  });

  it('keeps a message that waited for the turn the server stopped in', () => {
    const { threads, open, closeAll } = startServer();
    const { id } = threads.create();
    open(id).send('one');
    open(id).send('two');

    closeAll();

    expect(daos.threadMessageDao.listByThread({ threadId: id }).map(({ content }) => content)).toEqual(['one', 'two']);
  });

  it('keeps what the agent had written of a reply when the server stops, unless it was blank', async () => {
    // Arrange
    const before = startServer();
    const [written, blank] = [before.threads.create(), before.threads.create()];
    before.open(written.id).send('Count');
    before.open(blank.id).send('Count');
    before.agents[0]?.emit({ type: 'text_delta', text: '1, 2,' }, { type: 'text_delta', text: ' 3' });
    before.agents[1]?.emit({ type: 'text_delta', text: '\n' });
    await vi.waitFor(() => {
      expect(opened(before.open(written.id))).toMatchObject({ partialReply: '1, 2, 3' });
    });

    // Act
    before.closeAll();
    const after = startServer();

    // Assert
    const reply = daos.threadMessageDao.listByThread({ threadId: written.id }).at(-1);
    expect(opened(after.open(written.id))).toMatchObject({
      messages: [{ content: 'Count' }, { role: 'assistant', content: '1, 2, 3' }],
      partialReply: null,
      turns: [{ outcome: 'interrupted', seq: (reply?.seq ?? 0) + 1 }]
    });
    expect(daos.threadMessageDao.listByThread({ threadId: blank.id })).toHaveLength(1);
  });

  it('lets go of a reply under way with the thread it is in', async () => {
    const { agents, threads, open } = startServer();
    const { id } = threads.create();
    open(id).send('Count');
    agents[0]?.emit({ type: 'text_delta', text: '1, 2' });
    await vi.waitFor(() => {
      expect(opened(open(id))).toMatchObject({ partialReply: '1, 2' });
    });

    threads.delete(id);
    expect(daos.threadMessageDao.listByThread({ threadId: id })).toEqual([]);
  });

  it('has a thread’s agent continue its session after a restart', async () => {
    // Arrange
    const before = startServer();
    const { id } = before.threads.create();
    before.open(id).send('Remember pelican');
    before.agents[0]?.emit(sessionResumable('s1'), turnEnded());
    await vi.waitFor(() => {
      expect(before.statusOf(id)).toBe('finished');
    });
    before.closeAll();

    // Act
    const after = startServer();
    after.open(id).send('Which word?');

    // Assert
    expect(after.agents[0]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
  });

  it('says the model a thread’s next turn runs on by name: its harness’s, until a message names one of the agent it chooses', () => {
    const { agents, threads, open } = startServer();
    const { id } = threads.create();
    expect(threads.get(id).model).toBe('claude-opus-5-5');

    open(id).send('hi', { agentId: BUILT_IN_AGENT_ID.codex, model: 'gpt-6.2-sol' });

    expect(threads.get(id)).toMatchObject({ agent: { harness: 'codex' }, model: 'gpt-6.2-sol' });
    expect(agents[0]).toMatchObject({ harness: 'codex', profile: { model: 'gpt-6.2-sol' } });
  });

  it('forgets a thread’s session with the thread', () => {
    const { threads } = startServer();
    const { id } = threads.create();
    daos.threadSessionDao.save({ threadId: id, harness: 'claude', resumeState: { sessionId: 's1' } });

    threads.delete(id);

    expect(daos.threadSessionDao.get({ threadId: id })).toBeNull();
  });

  it('puts the threads of a deleted agent with the built-in one of the harness they run on, which starts anew', () => {
    // Arrange
    const { agents, agentService, threads, open } = startServer();
    const reviewer = agentService.create({
      name: 'Reviewer',
      harness: 'claude',
      model: 'claude-opus-5-6',
      effort: null,
      instructions: 'Review.',
      skillIds: []
    });
    const other = agentService.create({ name: 'Other', harness: 'claude', model: null, effort: null, instructions: '', skillIds: [] });
    const begin = (agentId: string): string => {
      const { id } = threads.create();
      open(id).send('hi', { agentId: agentId });
      daos.threadSessionDao.save({ threadId: id, harness: 'claude', resumeState: { sessionId: id } });
      return id;
    };
    const onClaude = begin(reviewer.id);
    agentService.update(reviewer.id, { harness: 'codex', model: null });
    const onCodex = begin(reviewer.id);
    const withOther = begin(other.id);
    const onThreadsChange = vi.fn();
    threads.onThreadsChange(onThreadsChange);

    // Act
    agentService.delete(reviewer.id);

    // Assert
    const plain = { model: null, effort: null, instructions: '' };
    expect(daos.threadDao.get({ id: onClaude })).toMatchObject({ agentId: BUILT_IN_AGENT_ID.claude, agentName: 'Claude', ...plain });
    expect(daos.threadDao.get({ id: onCodex })).toMatchObject({ agentId: BUILT_IN_AGENT_ID.codex, agentName: 'Codex', ...plain });
    expect(daos.threadDao.get({ id: withOther })).toMatchObject({ agentId: other.id, agentName: 'Other' });
    expect([onClaude, onCodex, withOther].map((threadId) => daos.threadSessionDao.get({ threadId }) !== null)).toEqual([
      false,
      false,
      true
    ]);
    expect(agents.map(({ isClosed }) => isClosed)).toEqual([false, false, false]);
    expect(onThreadsChange).toHaveBeenCalledOnce();
  });

  it('says a thread is with its deleted agent until the turn that agent is on has ended', async () => {
    // Arrange
    const { agents, agentService, threads, open } = startServer();
    const reviewer = agentService.create({
      name: 'Reviewer',
      harness: 'claude',
      model: null,
      effort: null,
      instructions: 'Review.',
      skillIds: []
    });
    const { id } = threads.create();
    open(id).send('hi', { agentId: reviewer.id });
    const agentOf = () => threads.get(id).agent.name;

    // Act and assert
    agentService.delete(reviewer.id);
    expect(agentOf()).toBe('Reviewer');
    agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(agentOf()).toBe('Claude');
    });
  });

  it('ends every live thread at close, and waits for each agent’s process to end', async () => {
    // Arrange
    const { agents, threads, open, close } = startServer();
    const { id } = threads.create();
    open(id).send('hi');
    const ending = Promise.withResolvers<undefined>();
    const agent = agents[0];
    if (agent) {
      agent.closing = ending.promise;
    }
    const settling = { isSettled: false };

    // Act
    const settled = close().then(() => {
      settling.isSettled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const isSettledBefore = settling.isSettled;
    ending.resolve(undefined);
    await settled;

    // Assert
    expect(agent?.isClosed).toBe(true);
    expect(isSettledBefore).toBe(false);
    expect(settling.isSettled).toBe(true);
  });

  it('leaves alone the threads that were not working when the server stopped', () => {
    const idle = seedThread(daos);

    const { statusOf } = startServer();

    expect(daos.threadTurnDao.listByThread({ threadId: idle.id })).toEqual([]);
    expect(statusOf(idle.id)).toBe('waiting');
  });

  it('says the list changed when a thread is renamed', () => {
    const { threads } = startServer();
    const { id } = threads.create();
    const changed = vi.fn();
    threads.onThreadsChange(changed);

    const renamed = threads.rename(id, 'Plans');

    expect(renamed).toEqual({ ...threads.get(id), title: 'Plans' });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('keeps the title a thread was renamed to when its first message comes', () => {
    const { threads, open } = startServer();
    const { id } = threads.create();

    threads.rename(id, 'Plans');
    open(id).send('hi');

    expect(threads.get(id).title).toBe('Plans');
  });

  it('says a thread is gone once deleted, and only once', () => {
    const { threads } = startServer();
    const { id } = threads.create('Plans');

    threads.delete(id);

    expect(() => {
      threads.delete(id);
    }).toThrow(NotFoundError);
    expect(() => threads.get(id)).toThrow(NotFoundError);
  });

  describe('the skills of a thread', () => {
    const notes = {
      name: 'release-notes',
      description: 'Writes release notes.',
      instructions: 'Group them.',
      files: [],
      invocableBy: 'anyone' as const
    };
    const reviewer = { name: 'Reviewer', harness: 'claude', model: null, effort: null, instructions: '' } as const;

    it('are those of its agent as they are with its first message, which its agent reads from a folder of the thread’s', () => {
      // Arrange
      const { agents, agentService, skillService, threads, open } = startServer();
      const skill = skillService.create(notes);
      skillService.update(skill.id, { instructions: 'Keep them short.' });
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
      const { id } = threads.create();

      // Act
      open(id).send('hi', { agentId });

      // Assert
      expect(threads.skillsOf(id)).toMatchObject([
        { skillId: skill.id, name: 'release-notes', version: 2, instructions: 'Keep them short.' }
      ]);
      expect(agents[0]?.profile.skills).toEqual([{ name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' }]);
      expect(agents[0]?.skillsFolder).toBe(`/workspace/.skills/${id}/cortex`);
    });

    it('are told to the clients by name, with the thread and in the list of threads, and none before its first message', () => {
      // Arrange
      const { agentService, skillService, threads, open } = startServer();
      const skill = skillService.create(notes);
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
      const [{ id }, { id: other }] = [threads.create(), threads.create()];
      const told = { name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const };

      // Act
      open(id).send('hi', { agentId });

      // Assert
      expect(threads.get(id).skills).toEqual([told]);
      expect(threads.list().map((thread) => [thread.id, thread.skills])).toEqual(
        expect.arrayContaining([
          [id, [told]],
          [other, []]
        ])
      );
    });

    it('say whether a message can call them, as the skill said when the thread took it, to the agent and to the clients', () => {
      // Arrange
      const { agents, agentService, skillService, threads, open } = startServer();
      const skill = skillService.create({ ...notes, invocableBy: 'agent' as const });
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
      const { id } = threads.create();

      // Act
      open(id).send('hi', { agentId });
      skillService.update(skill.id, { invocableBy: 'anyone' as const });

      // Assert
      expect(agents[0]?.profile.skills).toEqual([{ name: 'release-notes', description: 'Writes release notes.', invocableBy: 'agent' }]);
      expect(threads.get(id).skills).toEqual([{ name: 'release-notes', description: 'Writes release notes.', invocableBy: 'agent' }]);
    });

    it('are those of the built-in agent a thread was made with, as they are by its first message', () => {
      const { agents, agentService, skillService, threads, open } = startServer();
      const { id } = threads.create();
      const skill = skillService.create(notes);
      agentService.update(BUILT_IN_AGENT_ID.claude, { skillIds: [skill.id] });

      open(id).send('hi');

      expect(threads.skillsOf(id).map(({ name }) => name)).toEqual(['release-notes']);
      expect(agents[0]?.profile.skills).toHaveLength(1);
    });

    it('stay as they were when a skill changes, leaves the agent or is deleted, while the thread stays on its model', async () => {
      // Arrange
      const { agents, agentService, skillService, threads, open } = startServer();
      const skill = skillService.create(notes);
      const other = skillService.create({ ...notes, name: 'code-review' });
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id, other.id] });
      const { id } = threads.create();
      open(id).send('hi', { agentId });
      agents[0]?.emit(turnEnded());

      // Act: with a message that names the model it is on, and another effort, which starts another session.
      skillService.update(skill.id, { instructions: 'Keep them short.' });
      agentService.update(agentId, { skillIds: [] });
      skillService.delete(other.id);
      open(id).send('more', { model: 'claude-opus-5-5', effort: 'max' });
      await vi.waitFor(() => {
        expect(agents).toHaveLength(2);
      });

      // Assert
      expect(threads.skillsOf(id).map(({ name, version, instructions }) => [name, version, instructions])).toEqual([
        ['code-review', 1, 'Group them.'],
        ['release-notes', 1, 'Group them.']
      ]);
      expect(agents[1]?.profile.skills.map(({ name }) => name)).toEqual(['code-review', 'release-notes']);
    });

    it('are taken again, as its agent has them by then, with a message that switches the thread to another model', async () => {
      // Arrange
      const { agents, agentService, skillService, threads, open } = startServer();
      const skill = skillService.create(notes);
      const dropped = skillService.create({ ...notes, name: 'code-review' });
      const added = skillService.create({ ...notes, name: 'docs', description: 'Writes the docs.' });
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id, dropped.id] });
      const { id } = threads.create();
      open(id).send('hi', { agentId });
      agents[0]?.emit(turnEnded());
      skillService.update(skill.id, { instructions: 'Keep them short.' });
      agentService.update(agentId, { skillIds: [skill.id, added.id] });

      // Act
      open(id).send('more', { model: 'claude-opus-5-6' });
      await vi.waitFor(() => {
        expect(agents).toHaveLength(2);
      });

      // Assert: the thread has them, the clients are told of them, and the session on the other model reads them.
      expect(threads.skillsOf(id).map(({ name, version, instructions }) => [name, version, instructions])).toEqual([
        ['docs', 1, 'Group them.'],
        ['release-notes', 2, 'Keep them short.']
      ]);
      expect(threads.get(id).skills.map(({ name }) => name)).toEqual(['docs', 'release-notes']);
      expect(agents[1]).toMatchObject({
        profile: { model: 'claude-opus-5-6', skills: [{ name: 'docs', description: 'Writes the docs.' }, { name: 'release-notes' }] },
        skillsFolder: `/workspace/.skills/${id}/cortex`
      });
    });

    it('leave the agents with a deleted skill, and a thread that starts later has it no more', () => {
      const { agents, agentService, skillService, threads, open } = startServer();
      const skill = skillService.create(notes);
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });

      skillService.delete(skill.id);
      const { id } = threads.create();
      open(id).send('hi', { agentId });

      expect(agentService.find(agentId)?.skillIds).toEqual([]);
      expect(threads.skillsOf(id)).toEqual([]);
      expect(agents[0]).toMatchObject({ profile: { skills: [] }, skillsFolder: undefined });
    });

    it('become those of the built-in agent when the thread’s own agent is deleted', () => {
      // Arrange
      const { agentService, skillService, threads, open } = startServer();
      const skill = skillService.create(notes);
      const other = skillService.create({ ...notes, name: 'code-review' });
      const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
      agentService.update(BUILT_IN_AGENT_ID.claude, { skillIds: [other.id] });
      const { id } = threads.create();
      open(id).send('hi', { agentId });

      // Act
      agentService.delete(agentId);

      // Assert
      expect(threads.skillsOf(id).map(({ name }) => name)).toEqual(['code-review']);
    });
  });
});
