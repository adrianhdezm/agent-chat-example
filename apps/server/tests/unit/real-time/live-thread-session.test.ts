import { afterEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../src/db/schemas/agent.schema.ts';
import { DEFAULT_ENVIRONMENT_ID } from '../../../src/db/schemas/environment.schema.ts';
import { AGENT_INSTRUCTIONS } from '../../../src/models/instructions.model.ts';
import { IDLE_SESSION_MS } from '../../../src/real-time/live-thread.ts';
import { sessionResumable, turnEnded } from '../../utils/fake-agent.ts';
import { closeTestDbs, setUp } from '../../utils/live-thread-setup.ts';

describe('live-thread, its session and its agent', () => {
  afterEach(closeTestDbs);

  describe('its session', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is saved as soon as the agent says what continues it, and goes to no client', async () => {
      const { agents, daos, events, liveThread, threadId } = setUp();

      liveThread.send('hi');
      agents[0]?.emit(sessionResumable('s1'), { type: 'turn_started' });
      await vi.waitFor(() => {
        expect(daos.threadSessionDao.get({ threadId })).toMatchObject({ harness: 'claude', resumeState: { sessionId: 's1' } });
      });

      expect(JSON.stringify(events)).not.toContain('s1');
    });

    it('is continued by the next agent when the one before died', async () => {
      // Arrange
      const { agents, lastEventIs, liveThread } = setUp();
      liveThread.send('one');
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');

      // Act
      agents[0]?.close();
      await lastEventIs('agent_failed');
      liveThread.send('two');

      // Assert
      expect(agents[0]?.resumedFrom).toBeUndefined();
      expect(agents[1]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
      expect(agents[1]?.sent).toEqual(['two']);
    });

    it('is closed once it sits idle, without a word to the clients, and continued by the next message', async () => {
      // Arrange
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { agents, events, lastEventIs, liveThread } = setUp();
      liveThread.send('one');
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');
      const eventCount = events.length;

      // Act
      vi.advanceTimersByTime(IDLE_SESSION_MS);
      await vi.waitFor(() => {
        expect(agents[0]?.isClosed).toBe(true);
      });
      liveThread.send('two');

      // Assert
      expect(events.slice(eventCount).map(({ type }) => type)).toEqual(['message_added', 'turn_started']);
      expect(agents[1]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
    });

    it('stays open while the agent works, however long', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { agents, liveThread } = setUp();

      liveThread.send('one');
      vi.advanceTimersByTime(IDLE_SESSION_MS * 2);

      expect(agents[0]?.isClosed).toBe(false);
    });

    it('is forgotten when it cannot be continued, which the clients are told while the agent goes on', async () => {
      // Arrange
      const { agents, daos, lastEventIs, liveThread, threadId } = setUp();
      daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 'gone' } });

      // Act
      liveThread.send('hi');
      agents[0]?.emit({ type: 'session_reset' });
      await lastEventIs('agent_reset');

      // Assert
      expect(agents[0]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 'gone' } });
      expect(daos.threadSessionDao.get({ threadId })).toBeNull();
      expect(liveThread.status).toBe('working');
    });
  });

  describe('its agent', () => {
    const reviewer = { name: 'Reviewer', harness: 'claude', model: 'opus', instructions: 'Review code.' } as const;

    it('is taken as it is with the first message, and stays so when it is changed', () => {
      // Arrange
      const { agents, daos, liveThread, threadId } = setUp();
      const { id } = daos.agentDao.create(reviewer);

      // Act
      const refusal = liveThread.send('hi', { agentId: id });
      daos.agentDao.update({ id, name: 'Other', instructions: 'Do else.' });

      // Assert
      expect(refusal).toBeUndefined();
      expect(agents[0]?.profile).toMatchObject({ model: 'opus' });
      expect(agents[0]?.profile.instructions).toMatch(/^Review code\.\n\nYour commands/);
      expect(daos.threadDao.get({ id: threadId })).toMatchObject({ agentId: id, agentName: 'Reviewer', instructions: 'Review code.' });
      expect(liveThread.send('more', { agentId: id })).toBeUndefined();
      expect(liveThread.send('more', { agentId: BUILT_IN_AGENT_ID.claude })).toBe(
        'This thread is with Reviewer, which cannot change once something has been said in it.'
      );
    });

    it('makes way for another once the turn it is on has ended, also for a message that waited', async () => {
      // Arrange
      const { agents, daos, events, liveThread, threadId } = setUp();
      liveThread.send('one');
      liveThread.send('two');

      // Act
      liveThread.startAnew();
      expect(agents[0]?.isClosed).toBe(false);
      agents[0]?.emit({ type: 'text', text: 'first' }, sessionResumable('old'), turnEnded());
      await vi.waitFor(() => {
        expect(agents).toHaveLength(2);
      });

      // Assert
      expect(agents[0]).toMatchObject({ sent: ['one'], isClosed: true });
      expect(agents[1]).toMatchObject({ sent: ['two'], resumedFrom: undefined });
      expect(daos.threadSessionDao.get({ threadId })).toBeNull();
      expect(events.map(({ type }) => type).slice(-3)).toEqual(['message_added', 'turn_started', 'agent_reset']);
    });

    it('makes way at once between turns, and the clients are told with the next message only', async () => {
      // Arrange
      const { agents, events, lastEventIs, liveThread } = setUp();
      liveThread.send('one');
      agents[0]?.emit(turnEnded());
      await lastEventIs('turn_ended');

      // Act
      liveThread.startAnew();
      expect(agents[0]?.isClosed).toBe(true);
      await lastEventIs('turn_ended');
      liveThread.send('two');
      agents[1]?.emit(sessionResumable('new'), turnEnded());
      await lastEventIs('turn_ended');
      liveThread.send('three');

      // Assert
      expect(agents[1]?.sent).toEqual(['two', 'three']);
      expect(events.filter(({ type }) => type === 'agent_reset')).toHaveLength(1);
    });

    it('is told what every agent is when it has no instructions of its own', () => {
      const { agents, liveThread } = setUp();

      liveThread.send('hi');

      expect(agents[0]?.profile.model).toBeNull();
      expect(agents[0]?.profile.instructions.startsWith(`${AGENT_INSTRUCTIONS}\n\nYour commands`)).toBe(true);
    });

    it('refuses one that is gone, and keeps the message out', () => {
      const { liveThread, messagesOf, threadId } = setUp();

      const refusal = liveThread.send('hi', { agentId: crypto.randomUUID() });

      expect(refusal).toBe('That agent is gone. Pick another one.');
      expect(messagesOf(threadId)).toEqual([]);
    });

    it('refuses one on a harness this server cannot run, and keeps the message out', () => {
      const { agents, daos, liveThread, messagesOf, threadId } = setUp();

      const refusal = liveThread.send('hi', { agentId: BUILT_IN_AGENT_ID.codex });

      expect(refusal).toBe('Codex is not set up on this server.');
      expect(agents).toHaveLength(0);
      expect(messagesOf(threadId)).toEqual([]);
      expect(daos.threadDao.get({ id: threadId })?.harness).toBe('claude');
    });

    it('says so when the thread runs on a harness this server cannot run', async () => {
      const { agents, daos, lastEventIs, liveThread, threadId, events } = setUp();
      daos.threadDao.update({ id: threadId, harness: 'codex' });

      liveThread.send('hi');
      await lastEventIs('agent_failed');

      expect(agents).toHaveLength(0);
      expect(events.at(-1)).toMatchObject({ message: 'This thread runs on Codex, which is not set up on this server.' });
      // Seen by whoever follows the thread, as any end of a turn.
      expect(liveThread.status).toBe('waiting');
    });
  });

  describe('its environment', () => {
    it('is the workspace itself for a thread from before there were any, which can still take one until something is said', () => {
      const before = setUp();
      before.liveThread.send('hi');
      expect(before.agents[0]?.place.cwd).toBe('/workspace');

      const { agents, daos, liveThread, threadId } = setUp();
      const { id } = daos.environmentDao.create({ name: 'App', folder: 'app' });
      expect(liveThread.send('hi', { environmentId: id })).toBeUndefined();
      const copy = daos.threadDao.get({ id: threadId })?.workingCopyId;
      expect(copy).toEqual(expect.any(String));
      expect(agents[0]?.place.cwd).toBe(`/workspace/app/copies/${String(copy)}`);
    });

    it('stays the folder that threads shared for one that began there, as its agent finds what was said by it', () => {
      const { agents, daos, liveThread, threadId } = setUp();
      const { id: environmentId } = daos.environmentDao.create({ name: 'App', folder: 'app' });
      daos.threadDao.update({ id: threadId, environmentId, environmentName: 'App' });
      daos.threadMessageDao.create({ threadId, role: 'user', content: 'before' });

      liveThread.send('more');

      expect(agents[0]?.place.cwd).toBe('/workspace/app/shared');
      expect(daos.threadDao.get({ id: threadId })?.workingCopyId).toBeNull();
    });

    it('leaves the thread as it was when the agent or the environment chosen with it is gone', () => {
      const { agents, daos, liveThread, threadId } = setUp();
      const gone = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

      const { id: agentId } = daos.agentDao.create({ name: 'Reviewer', harness: 'claude', model: null, instructions: '' });

      expect(liveThread.send('hi', { agentId, environmentId: gone })).toBe('That environment is gone. Pick another one.');
      expect(liveThread.send('hi', { agentId: gone, environmentId: DEFAULT_ENVIRONMENT_ID })).toBe('That agent is gone. Pick another one.');
      expect(agents).toHaveLength(0);
      expect(daos.threadDao.get({ id: threadId })).toMatchObject({ agentId: BUILT_IN_AGENT_ID.claude, environmentId: null });
    });

    it('is told to its agent as it was with the first message, with the variables and websites as they are with each message', async () => {
      // Arrange
      const { agents, daos, events, lastEventIs, liveThread } = setUp();
      const variable = { name: 'JIRA_PROJECT', value: 'ABC', description: 'Where our tickets are' };
      const plain = { name: 'STAGE', value: 'test', description: '' };
      const environment = { name: 'Shop', folder: 'shop', description: 'The web shop.', variables: [variable, plain] };
      const { id } = daos.environmentDao.create(environment);
      liveThread.send('hi', { environmentId: id });
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');

      // Act
      const variables = [{ ...variable, value: 'XYZ' }];
      daos.environmentDao.update({ id, description: 'Something else.', variables, allowedWebsites: ['github.com', '*.github.com'] });
      liveThread.send('more');
      agents[1]?.emit(turnEnded());
      await lastEventIs('turn_ended');
      liveThread.send('and more');

      // Assert
      const instructions = [
        AGENT_INSTRUCTIONS,
        'You work in the environment "Shop".',
        'The web shop.',
        'Variables your commands have:\n- JIRA_PROJECT: Where our tickets are\n- STAGE'
      ].join('\n\n');
      const network = [
        'Your commands have no network. They cannot open a port either',
        'Your commands reach only these websites: github.com, *.github.com. They cannot open a port either'
      ];
      expect(agents).toHaveLength(2);
      expect(agents[1]?.place.cwd).toBe(agents[0]?.place.cwd);
      expect(agents[0]).toMatchObject({ isClosed: true, sent: ['hi'] });
      expect(agents[1]).toMatchObject({ resumedFrom: { data: { sessionId: 's1' } }, sent: ['more', 'and more'] });
      for (const [index, { profile }] of agents.entries()) {
        expect(profile.instructions).toContain(`${instructions}\n\n${network[index] ?? ''}`);
      }
      expect(agents.map(({ place }) => place.websites)).toEqual([[], ['github.com', '*.github.com']]);
      expect(events.map(({ type }) => type)).not.toContain('agent_failed');
      expect(agents.map(({ place }) => place.variables)).toEqual([{ JIRA_PROJECT: 'ABC', STAGE: 'test' }, { JIRA_PROJECT: 'XYZ' }]);
    });

    it('is told as it is by the first message, also when it changed since the thread was made', () => {
      const { agents, daos, liveThread, threadId } = setUp();
      const { id } = daos.environmentDao.create({ name: 'Shop', folder: 'shop' });
      daos.threadDao.update({ id: threadId, environmentId: id, environmentName: 'Shop' });
      daos.environmentDao.update({ id, description: 'The web shop.' });

      liveThread.send('hi');

      expect(agents[0]?.profile.instructions).toContain('The web shop.');
    });
  });
});
