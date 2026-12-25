import { afterEach, describe, expect, it } from 'vitest';

import type { HarnessEvent } from '../../../../src/harness/harness.interface.ts';
import { turnEnded } from '../../../utils/fake-harness.ts';
import { closeTestDbs, opened, setUp } from '../../../utils/thread-setup.ts';

const TWO = '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a02';
const THREE = '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a03';

const toolStarted: HarnessEvent = {
  type: 'tool_started',
  toolUseId: 't1',
  toolName: 'bash',
  nativeToolName: 'Bash',
  toolInput: { command: 'sleep 3' }
};

describe('thread.actor, with messages that wait', () => {
  afterEach(closeTestDbs);

  /** A thread whose agent is on the turn of `one`, with `two` and `three` waiting for it to end. */
  function waiting() {
    const thread = setUp();
    thread.liveThread.send('one');
    thread.liveThread.send('two', { commandId: TWO });
    thread.liveThread.send('three', { commandId: THREE });
    return thread;
  }

  it('gives the agent a message that is to go now at once while it uses a tool, and says it within the turn', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread, messagesOf, threadId } = waiting();
    agents[0]?.emit(toolStarted);
    await lastEventIs('tool_started');

    // Act
    liveThread.sendNow(THREE);

    // Assert
    expect(agents[0]?.sent).toEqual(['one', 'three']);
    expect(events.at(-1)).toMatchObject({ type: 'message_added', message: { role: 'user', content: 'three', commandId: THREE } });
    expect(opened(liveThread)).toMatchObject({ isWorking: true, queuedMessages: [{ content: 'two', isNext: false }] });
    // It started no turn, so it names no model.
    expect(messagesOf(threadId).map(({ content, model }) => [content, model === null])).toEqual([
      ['one', false],
      ['three', true]
    ]);
  });

  it('gives one that is to go now with the next tool the agent uses, and says until then that it is next', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread, threadId } = waiting();

    // Act
    liveThread.sendNow(THREE);
    const asked = { sent: [...(agents[0]?.sent ?? [])], told: events.at(-1) };
    agents[0]?.emit(toolStarted);
    await lastEventIs('message_added');

    // Assert
    expect(asked.sent).toEqual(['one']);
    expect(asked.told).toEqual({
      type: 'queue_changed',
      threadId,
      queuedMessages: [
        { content: 'three', files: [], commandId: THREE, isNext: true },
        { content: 'two', files: [], commandId: TWO, isNext: false }
      ]
    });
    expect(agents[0]?.sent).toEqual(['one', 'three']);
    expect(events.slice(-2).map(({ type }) => type)).toEqual(['tool_started', 'message_added']);
    expect(opened(liveThread)).toMatchObject({ queuedMessages: [{ content: 'two', isNext: false }] });
  });

  it('starts the next turn with one that is to go now, when the turn ends before the agent uses a tool', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread, messagesOf, threadId } = waiting();
    liveThread.sendNow(THREE);

    // Act
    agents[0]?.emit({ type: 'text', text: 'Done.' }, turnEnded());
    await lastEventIs('turn_started');

    // Assert
    expect(agents[0]?.sent).toEqual(['one', 'three']);
    expect(messagesOf(threadId).map(({ content, model }) => [content, model === null])).toEqual([
      ['one', false],
      ['Done.', true],
      ['three', false]
    ]);
    expect(opened(liveThread)).toMatchObject({ queuedMessages: [{ content: 'two', isNext: false }] });
  });

  it('gives none to an agent that was asked to stop: the message starts the next turn', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread } = waiting();
    agents[0]?.emit(toolStarted);
    await lastEventIs('tool_started');
    await liveThread.stop();

    // Act
    liveThread.sendNow(THREE);
    const whileStopping = { sent: [...(agents[0]?.sent ?? [])], told: events.at(-1)?.type };
    agents[0]?.emit(turnEnded('stopped'));
    await lastEventIs('turn_started');

    // Assert
    expect(whileStopping).toEqual({ sent: ['one'], told: 'queue_changed' });
    expect(agents[0]?.sent).toEqual(['one', 'three']);
  });

  it('takes a message that waits out of the queue, unsaid', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread, messagesOf, threadId } = waiting();

    // Act
    liveThread.unqueue(TWO);
    const told = events.at(-1);
    agents[0]?.emit({ type: 'text', text: 'Done.' }, turnEnded());
    await lastEventIs('turn_started');

    // Assert
    expect(told).toEqual({
      type: 'queue_changed',
      threadId,
      queuedMessages: [{ content: 'three', files: [], commandId: THREE, isNext: false }]
    });
    expect(agents[0]?.sent).toEqual(['one', 'three']);
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'Done.', 'three']);
    expect(opened(liveThread)).toMatchObject({ queuedMessages: [] });
  });

  it('leaves a message as it is once its turn has started', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread } = waiting();
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_started');
    agents[0]?.emit(toolStarted);
    await lastEventIs('tool_started');
    const before = events.length;

    // Act
    liveThread.sendNow(TWO);
    liveThread.unqueue(TWO);

    // Assert
    expect(events).toHaveLength(before);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
    expect(opened(liveThread)).toMatchObject({ queuedMessages: [{ content: 'three' }] });
  });

  it('says what was to go now first when the agent dies, with the others that waited', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread, messagesOf, threadId } = waiting();
    liveThread.sendNow(THREE);

    // Act
    void agents[0]?.close();
    await lastEventIs('agent_failed');

    // Assert
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'three', 'two']);
  });
});
