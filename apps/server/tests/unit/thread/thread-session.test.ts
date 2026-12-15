import { describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@agent-chat/shared';

import type { StartAgent } from '../../../src/models/agent.model.ts';
import { ThreadSession } from '../../../src/thread/thread-session.ts';
import { ThreadStore } from '../../../src/thread/thread-store.ts';
import { fakeStarter } from '../../utils/fake-agent.ts';

function setUp(start?: StartAgent) {
  const store = new ThreadStore();
  const thread = store.createThread();
  const { agents, startAgent } = fakeStarter();
  const session = new ThreadSession(thread.id, store, start ?? startAgent);
  const events: ServerEvent[] = [];
  session.subscribe((event) => events.push(event));
  return { agents, threadId: thread.id, events, session, store };
}

describe('thread-session', () => {
  it('starts no agent until the first message', () => {
    const { agents, session } = setUp();
    expect(agents).toHaveLength(0);

    session.send('hi');

    expect(agents[0]?.sent).toEqual(['hi']);
  });

  it('passes every message to the same agent, also while it is working', () => {
    const { agents, session } = setUp();

    session.send('one');
    session.send('two');

    expect(agents).toHaveLength(1);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
  });

  it('sends what the agent does, and keeps only what was said', async () => {
    // Arrange
    const { agents, threadId, events, session, store } = setUp();
    session.send('list files');

    // Act
    agents[0]?.emit(
      { type: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'text', text: 'None.' },
      { type: 'result', outcome: 'completed' }
    );
    await vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe('result');
    });

    // Assert
    expect(events).toEqual([
      { type: 'history', threadId, messages: [], isWorking: false },
      { type: 'user_message', threadId, content: 'list files' },
      { type: 'tool_use', threadId, toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'assistant_message', threadId, content: 'None.' },
      { type: 'result', threadId, outcome: 'completed' }
    ]);
    expect(store.getMessages(threadId)).toMatchObject([
      { role: 'user', content: 'list files' },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it('tells who opens the thread whether the agent is working', async () => {
    // Arrange
    const { agents, events, session } = setUp();
    const isWorking = (): boolean | undefined => {
      const opened: ServerEvent[] = [];
      const subscriber = (event: ServerEvent): void => {
        opened.push(event);
      };
      session.subscribe(subscriber);
      session.unsubscribe(subscriber);
      return opened[0]?.type === 'history' ? opened[0].isWorking : undefined;
    };
    const lastEventIs = (type: ServerEvent['type']) =>
      vi.waitFor(() => {
        expect(events.at(-1)?.type).toBe(type);
      });

    // Act
    const before = isWorking();
    session.send('one');
    const asked = isWorking();
    agents[0]?.emit({ type: 'result', outcome: 'completed' });
    await lastEventIs('result');
    const answered = isWorking();
    session.send('two');
    agents[0]?.close();
    await lastEventIs('error');
    const dead = isWorking();

    // Assert
    expect({ before, asked, answered, dead }).toEqual({ before: false, asked: true, answered: false, dead: false });
  });

  it('stops the agent only while it is working', async () => {
    // Arrange
    const { agents, threadId, events, session } = setUp();
    await session.stop();
    session.send('one');

    // Act
    await session.stop();
    agents[0]?.emit({ type: 'text', text: 'As far as I' }, { type: 'result', outcome: 'stopped' });
    await vi.waitFor(() => {
      expect(events.at(-1)).toEqual({ type: 'result', threadId, outcome: 'stopped' });
    });
    await session.stop();

    // Assert
    expect(agents[0]?.interrupts).toBe(1);
    expect(agents[0]?.isClosed).toBe(false);
  });

  it('says so when the agent cannot be stopped', async () => {
    // Arrange
    const { agents, threadId, events, session } = setUp();
    session.send('one');
    const agent = agents[0];
    if (agent) {
      agent.interrupt = () => Promise.reject(new Error('no answer'));
    }

    // Act
    await session.stop();

    // Assert
    expect(events.at(-1)).toEqual({ type: 'error', threadId, error: 'The agent could not be stopped' });
  });

  it('says so when the agent dies, and starts another with the next message', async () => {
    // Arrange
    const { agents, threadId, events, session } = setUp();
    session.send('one');

    // Act
    agents[0]?.close();
    await vi.waitFor(() => {
      expect(events.at(-1)).toMatchObject({ type: 'error', threadId });
    });
    session.send('two');

    // Assert
    expect(agents[1]?.sent).toEqual(['two']);
  });

  it('says so when the agent cannot start', () => {
    const { threadId, events, session } = setUp(() => {
      throw new Error('no binary');
    });

    session.send('hi');

    expect(events.at(-1)).toEqual({ type: 'error', threadId, error: 'The agent could not be started' });
  });
});
