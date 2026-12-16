import { afterEach, describe, expect, it, vi } from 'vitest';

import { IDLE_SESSION_MS } from '../../../src/real-time/live-thread.ts';
import { sessionResumable, turnEnded } from '../../utils/fake-agent.ts';
import { closeTestDbs, setUp } from '../../utils/live-thread-setup.ts';

describe('live-thread, its session and its harness', () => {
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

  describe('its harness', () => {
    it('refuses one this server cannot run, and keeps the message out', () => {
      const { agents, daos, liveThread, messagesOf, threadId } = setUp();

      const refusal = liveThread.send('hi', 'codex');

      expect(refusal).toBe('Codex is not set up on this server.');
      expect(agents).toHaveLength(0);
      expect(messagesOf(threadId)).toEqual([]);
      expect(daos.threadDao.get({ id: threadId })?.harness).toBe('claude');
    });

    it('says so when the thread runs on one this server cannot run', async () => {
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
});
