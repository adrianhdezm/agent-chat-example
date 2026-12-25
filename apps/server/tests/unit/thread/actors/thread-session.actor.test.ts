import { afterEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../../src/agent/agent.constants.ts';
import { IDLE_SESSION_MS } from '../../../../src/harness/harness.constants.ts';
import { AGENT_INSTRUCTIONS } from '../../../../src/thread/thread.constants.ts';
import { sessionResumable, turnEnded } from '../../../utils/fake-harness.ts';
import { closeTestDbs, setUp } from '../../../utils/thread-setup.ts';

describe('thread.actor, its session and its agent', () => {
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
      void agents[0]?.close();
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
    const reviewer = {
      name: 'Reviewer',
      harness: 'claude',
      model: 'claude-opus-5-6',
      effort: null,
      instructions: 'Review code.',
      skillIds: [] as string[],
      mcpServerIds: [] as string[]
    } as const;

    it('is taken as it is with the first message, and stays so when it is changed', () => {
      // Arrange
      const { agents, daos, liveThread, threadId } = setUp();
      const { id } = daos.agentDao.create(reviewer);

      // Act
      liveThread.send('hi', { agentId: id });
      daos.agentDao.update({ id, name: 'Other', instructions: 'Do else.' });

      // Assert
      expect(agents[0]?.profile).toMatchObject({ model: 'claude-opus-5-6' });
      expect(agents[0]?.profile.instructions).toMatch(/^Review code\.\n\nYour commands/);
      expect(daos.threadDao.get({ id: threadId })).toMatchObject({ agentId: id, agentName: 'Reviewer', instructions: 'Review code.' });
      expect(() => {
        liveThread.send('more', { agentId: id });
      }).not.toThrow();
      expect(() => {
        liveThread.send('more', { agentId: BUILT_IN_AGENT_ID.claude });
      }).toThrow('This thread is with Reviewer, which cannot change once something has been said in it.');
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

      expect(agents[0]?.profile.model).toBe('claude-opus-5-5');
      expect(agents[0]?.profile.instructions.startsWith(`${AGENT_INSTRUCTIONS}\n\nYour commands`)).toBe(true);
    });

    it('refuses one that is gone, and keeps the message out', () => {
      const { liveThread, messagesOf, threadId } = setUp();

      const send = () => {
        liveThread.send('hi', { agentId: crypto.randomUUID() });
      };

      expect(send).toThrow('That agent is gone. Pick another one.');
      expect(messagesOf(threadId)).toEqual([]);
    });

    it('refuses one on a harness this server cannot run, and keeps the message out', () => {
      const { agents, daos, liveThread, messagesOf, threadId } = setUp();

      const send = () => {
        liveThread.send('hi', { agentId: BUILT_IN_AGENT_ID.codex });
      };

      expect(send).toThrow('Codex is not set up on this server.');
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

  describe('its model', () => {
    const session = { harness: 'claude', data: { sessionId: 's1' } };

    it('is the one a message names, from the turn of that message, in a session that continues the one before', async () => {
      // Arrange
      const { agents, daos, lastEventIs, liveThread, threadId } = setUp();
      liveThread.send('one');
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');

      // Act
      liveThread.send('two', { model: 'claude-fable-5-2' });
      agents[1]?.emit(turnEnded());
      await lastEventIs('turn_ended');
      liveThread.send('three', { model: 'claude-fable-5-2' });

      // Assert
      expect(agents).toHaveLength(2);
      expect(agents[0]).toMatchObject({ isClosed: true, sent: ['one'], profile: { model: 'claude-opus-5-5' } });
      expect(agents[1]).toMatchObject({ resumedFrom: session, sent: ['two', 'three'], profile: { model: 'claude-fable-5-2' } });
      expect(daos.threadDao.get({ id: threadId })?.model).toBe('claude-fable-5-2');
    });

    it('changes for a message that waited once the turn before it has ended', async () => {
      // Arrange
      const { agents, liveThread } = setUp();
      liveThread.send('one');
      liveThread.send('two', { model: 'claude-fable-5-2' });
      expect(agents).toHaveLength(1);

      // Act
      agents[0]?.emit(sessionResumable('s1'), turnEnded());

      // Assert
      await vi.waitFor(() => {
        expect(agents[1]).toMatchObject({ resumedFrom: session, sent: ['two'], profile: { model: 'claude-fable-5-2' } });
      });
      expect(agents[0]).toMatchObject({ isClosed: true, sent: ['one'] });
    });

    it('is kept by name with each message whose turn starts, and told with it; a message no turn answers has none', async () => {
      // Arrange
      const { agents, events, lastEventIs, liveThread, messagesOf, threadId } = setUp();
      liveThread.send('one');
      liveThread.send('two', { model: 'claude-fable-5-2' });
      agents[0]?.emit(turnEnded());
      await vi.waitFor(() => {
        expect(agents[1]?.sent).toEqual(['two']);
      });
      liveThread.send('three');

      // Act
      void agents[1]?.close();
      await lastEventIs('agent_failed');

      // Assert
      const kept = [
        ['one', 'claude-opus-5-5'],
        ['two', 'claude-fable-5-2'],
        ['three', null]
      ];
      expect(messagesOf(threadId).map(({ content, model }) => [content, model])).toEqual(kept);
      const told = events.flatMap((event) => (event.type === 'message_added' ? [[event.message.content, event.message.model]] : []));
      expect(told).toEqual(kept);
    });

    it('works with the effort a message names, from the turn of that message, in a session that continues the one before', async () => {
      // Arrange
      const { agents, daos, lastEventIs, liveThread, threadId } = setUp();
      liveThread.send('one');
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');

      // Act
      liveThread.send('two', { effort: 'max' });
      agents[1]?.emit(turnEnded());
      await lastEventIs('turn_ended');
      liveThread.send('three', { effort: 'max' });

      // Assert
      expect(agents).toHaveLength(2);
      expect(agents[0]).toMatchObject({ isClosed: true, sent: ['one'], profile: { model: 'claude-opus-5-5', effort: null } });
      expect(agents[1]).toMatchObject({
        resumedFrom: session,
        sent: ['two', 'three'],
        profile: { model: 'claude-opus-5-5', effort: 'max' }
      });
      expect(daos.threadDao.get({ id: threadId })?.effort).toBe('max');
    });

    it('keeps with each message the effort its model works with: the one asked for, the model’s own, or none it takes', async () => {
      // Arrange
      const { agents, lastEventIs, liveThread, messagesOf, threadId } = setUp();
      const answered = async (index: number) => {
        agents[index]?.emit(turnEnded());
        await lastEventIs('turn_ended');
      };

      // Act
      liveThread.send('one');
      await answered(0);
      liveThread.send('two', { model: 'claude-opus-5', effort: 'max' });
      await answered(1);
      liveThread.send('three', { model: 'claude-haiku-4-5' });
      await answered(2);

      // Assert
      expect(messagesOf(threadId).map(({ content, model, effort }) => [content, model, effort])).toEqual([
        ['one', 'claude-opus-5-5', 'medium'],
        ['two', 'claude-opus-5', 'max'],
        ['three', 'claude-haiku-4-5', null]
      ]);
    });

    it('is refused when it is none of the harness the thread runs on, and the message kept out', () => {
      const { agents, daos, liveThread, messagesOf, threadId } = setUp();

      const send = () => {
        liveThread.send('hi', { model: 'gpt-6.1-sol' });
      };

      expect(send).toThrow('gpt-6.1-sol is not a model of Claude. Pick one of its own.');
      expect(agents).toHaveLength(0);
      expect(messagesOf(threadId)).toEqual([]);
      expect(daos.threadDao.get({ id: threadId })?.model).toBeNull();
    });
  });

  describe('where it works', () => {
    it('is a folder of its own, the same for each session', async () => {
      const { agents, lastEventIs, liveThread, threadId } = setUp();
      liveThread.send('hi');
      void agents[0]?.close();
      await lastEventIs('agent_failed');

      liveThread.send('more');

      expect(agents.map(({ cwd }) => cwd)).toEqual([`/workspace/${threadId}`, `/workspace/${threadId}`]);
    });

    it('is said to its agent to have no network, after its own instructions', () => {
      const { agents, liveThread } = setUp();

      liveThread.send('hi');

      expect(agents[0]?.profile.instructions).toBe(
        `${AGENT_INSTRUCTIONS}\n\nYour commands have no network. They cannot open a port either, so do not start a server. Your own web tools are not limited by this.`
      );
    });
  });

  it('leaves the thread as it was when the agent chosen with it is gone', () => {
    const { agents, daos, liveThread, threadId } = setUp();

    expect(() => {
      liveThread.send('hi', { agentId: '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11' });
    }).toThrow('That agent is gone. Pick another one.');

    expect(agents).toHaveLength(0);
    expect(daos.threadDao.get({ id: threadId })).toMatchObject({ agentId: BUILT_IN_AGENT_ID.claude });
  });
});
