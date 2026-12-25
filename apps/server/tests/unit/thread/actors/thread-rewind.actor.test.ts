import { afterEach, describe, expect, it } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../../src/agent/agent.constants.ts';
import { ConflictError } from '../../../../src/platform/errors/conflict.error.ts';
import { sessionResumable, turnEnded } from '../../../utils/fake-harness.ts';
import { closeTestDbs, opened, setUp } from '../../../utils/thread-setup.ts';

describe('thread.actor, rewound', () => {
  afterEach(closeTestDbs);

  /** A thread in which each of the messages was answered, in one session, which said where it was at the end of each turn. */
  async function answered(...contents: string[]) {
    const thread = setUp();
    const { agents, lastEventIs, liveThread, messagesOf, threadId } = thread;
    for (const [index, content] of contents.entries()) {
      liveThread.send(content);
      agents[0]?.emit(
        { type: 'tool_started', toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls' } },
        { type: 'tool_finished', toolUseId: 't1', isError: false },
        { type: 'text', text: `Reply to ${content}` },
        sessionResumable('s1', `after-${String(index + 1)}`),
        turnEnded()
      );
      await lastEventIs('turn_ended');
    }
    /** The id of the message of the user's that says this. */
    const idOf = (content: string): string => messagesOf(threadId).find((message) => message.content === content)?.id ?? '';
    return { ...thread, idOf };
  }

  it('takes a message and everything after it out of the thread, for everyone who follows it', async () => {
    // Arrange
    const { daos, events, idOf, liveThread, threadId } = await answered('one', 'two', 'three');

    // Act
    liveThread.rewind(idOf('two'));

    // Assert
    expect(events.at(-1)).toMatchObject({
      type: 'subscribed',
      threadId,
      messages: [{ content: 'one' }, { content: 'Reply to one' }],
      turns: [{ outcome: 'completed' }],
      toolCalls: [{ toolUseId: 't1' }],
      isWorking: false,
      partialReply: null,
      queuedMessages: []
    });
    expect(opened(liveThread)).toMatchObject({ messages: [{ content: 'one' }, { content: 'Reply to one' }] });
    expect(daos.threadDao.get({ id: threadId })).toMatchObject({
      inputTokens: 1200,
      cachedInputTokens: 900,
      cacheWriteInputTokens: 200,
      outputTokens: 30
    });
  });

  it('says the list of threads changed, as its tokens did', async () => {
    const { idOf, liveThread, statuses } = await answered('one', 'two');
    const before = statuses.length;

    liveThread.rewind(idOf('two'));

    expect(statuses.length).toBeGreaterThan(before);
  });

  it('ends its session, and has the next one go on from where that one was before the message', async () => {
    // Arrange
    const { agents, idOf, liveThread } = await answered('one', 'two', 'three');

    // Act
    liveThread.rewind(idOf('two'));
    liveThread.send('two again');

    // Assert
    expect(agents[0]?.isClosed).toBe(true);
    expect(agents[1]).toMatchObject({
      resumedFrom: { harness: 'claude', data: { sessionId: 's1', lastMessageId: 'after-3' } },
      rewoundTo: { harness: 'claude', data: { sessionId: 's1', lastMessageId: 'after-1' } },
      sent: ['two again']
    });
  });

  it('goes on in a session that no longer goes back, once that one says what continues it', async () => {
    // Arrange
    const { agents, idOf, lastEventIs, liveThread } = await answered('one', 'two');
    liveThread.rewind(idOf('two'));
    liveThread.send('two again');
    agents[1]?.emit(sessionResumable('s2', 'after-2-again'), turnEnded());
    await lastEventIs('turn_ended');

    // Act
    void agents[1]?.close();
    await lastEventIs('agent_failed');
    liveThread.send('three');

    // Assert
    expect(agents[2]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's2', lastMessageId: 'after-2-again' } });
    expect(agents[2]?.rewoundTo).toBeUndefined();
  });

  it('goes back to the same place again for the message that followed a rewind, though its session was another by then', async () => {
    // Arrange
    const { agents, idOf, lastEventIs, liveThread } = await answered('one', 'two');
    liveThread.rewind(idOf('two'));
    liveThread.send('two again');
    agents[1]?.emit(sessionResumable('s2', 'after-2-again'), turnEnded());
    await lastEventIs('turn_ended');

    // Act
    liveThread.rewind(idOf('two again'));
    liveThread.send('two once more');

    // Assert
    expect(agents[2]).toMatchObject({
      resumedFrom: { data: { sessionId: 's2' } },
      rewoundTo: { harness: 'claude', data: { sessionId: 's1', lastMessageId: 'after-1' } }
    });
  });

  it('starts anew when rewound to its first message, which gives it its title again and can choose its agent', async () => {
    // Arrange
    const { agents, daos, events, idOf, liveThread, threadId } = await answered('one', 'two');

    // Act and assert
    liveThread.rewind(idOf('one'));
    expect(daos.threadDao.get({ id: threadId })).toMatchObject({ title: 'New Thread', inputTokens: 0 });
    expect(daos.threadSessionDao.get({ threadId })).toBeNull();
    liveThread.send('another start', { agentId: BUILT_IN_AGENT_ID.claude });

    expect(daos.threadDao.get({ id: threadId })?.title).toBe('another start');
    expect(agents[1]).toMatchObject({ sent: ['another start'] });
    expect(agents[1]?.resumedFrom).toBeUndefined();
    expect(events.map(({ type }) => type)).not.toContain('agent_reset');
  });

  it('keeps a title of its own when rewound to its first message', async () => {
    const thread = setUp({ title: 'Plans' });
    thread.liveThread.send('one');
    thread.agents[0]?.emit(turnEnded());
    await thread.lastEventIs('turn_ended');

    thread.liveThread.rewind(thread.messagesOf(thread.threadId)[0]?.id ?? '');

    expect(thread.daos.threadDao.get({ id: thread.threadId })?.title).toBe('Plans');
  });

  it('says the agent goes on without what was said, when no session was there to continue before the message', async () => {
    // Arrange: the session before was lost with the second message, so nothing leads back to before it.
    const { agents, idOf, lastEventIs, liveThread } = await answered('one');
    void agents[0]?.close();
    await lastEventIs('agent_failed');
    liveThread.send('two');
    agents[1]?.emit({ type: 'session_reset' }, sessionResumable('s2'), turnEnded());
    await lastEventIs('turn_ended');

    // Act
    liveThread.rewind(idOf('two'));
    liveThread.send('two again');

    // Assert
    expect(agents[2]?.resumedFrom).toBeUndefined();
    await lastEventIs('agent_reset');
    expect(opened(liveThread)).toMatchObject({ messages: [{ content: 'one' }, { content: 'Reply to one' }, { content: 'two again' }] });
  });

  it('has a message take the place of another: the thread is rewound to that one, then goes on with this one', async () => {
    // Arrange
    const { agents, events, idOf, liveThread, messagesOf, threadId } = await answered('one', 'two');
    const before = events.length;

    // Act
    liveThread.send('two, corrected', { rewindTo: idOf('two') });

    // Assert
    expect(events.slice(before).map(({ type }) => type)).toEqual(['subscribed', 'message_added', 'turn_started']);
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'Reply to one', 'two, corrected']);
    expect(agents[1]).toMatchObject({ rewoundTo: { data: { lastMessageId: 'after-1' } }, sent: ['two, corrected'] });
  });

  it('refuses all of a message that takes the place of another when what it chooses cannot be, and leaves the thread whole', async () => {
    const { agents, idOf, liveThread, messagesOf, threadId } = await answered('one', 'two');

    expect(() => {
      liveThread.send('two, corrected', { rewindTo: idOf('two'), model: 'gpt-6.1-sol' });
    }).toThrow(ConflictError);

    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'Reply to one', 'two', 'Reply to two']);
    expect(agents).toHaveLength(1);
  });

  it('refuses while the agent works, which nothing changes', async () => {
    const { idOf, liveThread, messagesOf, threadId } = await answered('one');
    liveThread.send('two');

    expect(() => {
      liveThread.rewind(idOf('one'));
    }).toThrow('The agent is working. Stop it, or wait for it, then rewind.');

    expect(messagesOf(threadId)).toHaveLength(3);
  });

  it.each([
    ['one of the agent’s', (idOf: (content: string) => string) => idOf('Reply to one')],
    ['one the thread has not', () => crypto.randomUUID()]
  ])('refuses to rewind to a message that is %s', async (_case, messageId) => {
    const { idOf, liveThread, messagesOf, threadId } = await answered('one');

    expect(() => {
      liveThread.rewind(messageId(idOf));
    }).toThrow('That message is no longer in this thread.');

    expect(messagesOf(threadId)).toHaveLength(2);
  });
});
