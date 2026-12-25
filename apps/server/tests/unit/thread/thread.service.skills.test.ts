import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../src/agent/agent.constants.ts';
import { fakeHarnesses, turnEnded } from '../../utils/fake-harness.ts';
import { fakeWorkspace } from '../../utils/fake-workspace.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';
import { startThreadServices } from '../../utils/thread-services.ts';

describe('thread.service: the skills of a thread', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  function startServer() {
    const { agents, harnesses } = fakeHarnesses(daos.db);
    return { agents, ...startThreadServices(daos, { harnessService: harnesses, workspaceService: fakeWorkspace() }) };
  }

  const notes = {
    name: 'release-notes',
    description: 'Writes release notes.',
    instructions: 'Group them.',
    files: [],
    invocableBy: 'anyone' as const
  };
  const reviewer = {
    name: 'Reviewer',
    harness: 'claude',
    model: null,
    effort: null,
    instructions: '',
    mcpServerIds: [] as string[]
  } as const;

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
    expect(agents[0]?.profile.skills).toEqual([
      { id: skill.id, version: 2, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' }
    ]);
    expect(agents[0]?.skillsFolder).toBe(`/workspace/.skills/${id}/cortex`);
  });

  it('are told to the clients by name, with the thread and in the list of threads, and none before its first message', () => {
    // Arrange
    const { agentService, skillService, threads, open } = startServer();
    const skill = skillService.create(notes);
    const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
    const [{ id }, { id: other }] = [threads.create(), threads.create()];
    const told = {
      id: skill.id,
      version: 1,
      name: 'release-notes',
      description: 'Writes release notes.',
      invocableBy: 'anyone' as const
    };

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
    const skill = skillService.create({ ...notes, invocableBy: 'agent' });
    const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
    const { id } = threads.create();

    // Act
    open(id).send('hi', { agentId });
    skillService.update(skill.id, { invocableBy: 'anyone' });

    // Assert
    expect(agents[0]?.profile.skills).toEqual([
      { id: skill.id, version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'agent' }
    ]);
    expect(threads.get(id).skills).toEqual([
      { id: skill.id, version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'agent' }
    ]);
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

  it('are taken again, as its agent has them by then, when the thread is asked to, and read by the session of its next turn', async () => {
    // Arrange
    const { agents, agentService, skillService, threads, open } = startServer();
    const skill = skillService.create(notes);
    const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
    const { id } = threads.create();
    open(id).send('hi', { agentId });
    agents[0]?.emit({ type: 'session_resumable', state: { harness: 'claude', data: 'session-1' } }, turnEnded());
    await vi.waitFor(() => {
      expect(open(id).status).not.toBe('working');
    });
    skillService.update(skill.id, { instructions: 'Keep them short.' });

    // Act
    open(id).updateSkills();
    const told = threads.get(id).skills;
    open(id).send('more');
    await vi.waitFor(() => {
      expect(agents).toHaveLength(2);
    });

    // Assert: only the version differs, and the next session goes on from the one before.
    expect(told).toMatchObject([{ id: skill.id, version: 2 }]);
    expect(threads.skillsOf(id)).toMatchObject([{ version: 2, instructions: 'Keep them short.' }]);
    expect(agents[1]).toMatchObject({ profile: { skills: [{ version: 2 }] }, resumedFrom: { data: 'session-1' } });
  });

  it('leave the session as it is when the thread takes the same again', async () => {
    const { agents, agentService, skillService, threads, open } = startServer();
    const skill = skillService.create(notes);
    const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
    const { id } = threads.create();
    open(id).send('hi', { agentId });
    agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(open(id).status).not.toBe('working');
    });

    open(id).updateSkills();
    open(id).send('more');

    expect(agents.map(({ sent }) => sent)).toEqual([['hi', 'more']]);
  });

  it('stay as they are when the thread is asked to take them again while its agent works, which is refused', () => {
    const { agentService, skillService, threads, open } = startServer();
    const skill = skillService.create(notes);
    const { id: agentId } = agentService.create({ ...reviewer, skillIds: [skill.id] });
    const { id } = threads.create();
    open(id).send('hi', { agentId });
    skillService.update(skill.id, { instructions: 'Keep them short.' });

    expect(() => {
      open(id).updateSkills();
    }).toThrow('The agent is working. Stop it, or wait for it, then update the skills.');
    expect(threads.skillsOf(id)).toMatchObject([{ version: 1 }]);
  });

  it('are none before the first message, also when the thread is asked to take them, which is refused', () => {
    const { agentService, skillService, threads, open } = startServer();
    const skill = skillService.create(notes);
    agentService.update(BUILT_IN_AGENT_ID.claude, { skillIds: [skill.id] });
    const { id } = threads.create();

    expect(() => {
      open(id).updateSkills();
    }).toThrow('This thread has no messages yet. It takes the skills of its agent with the first one.');
    expect(threads.skillsOf(id)).toEqual([]);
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
