import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { ServerEvent } from '@agent-chat/protocol';

import { useOpenThread } from '~/contexts/open-thread-context';
import { OpenThreadProvider } from '~/contexts/open-thread-provider';
import { ThreadListProvider } from '~/contexts/thread-list-provider';

import { type FakeSocket, stubSocket } from '../utils/fake-socket';
import { type PendingRequest, stubApi, threadOf } from '../utils/stub-api';

const { id: threadId } = threadOf(1, 'Plans');

function added(role: 'user' | 'assistant'): ServerEvent {
  return {
    type: 'message_added',
    threadId,
    message: { id: '00000000-0000-4000-8000-000000000001', threadId, role, content: 'hi', createdAt: '2026-01-01T00:00:00.000Z' }
  };
}

function Providers({ children }: { readonly children: ReactNode }) {
  return (
    <ThreadListProvider>
      <OpenThreadProvider>{children}</OpenThreadProvider>
    </ThreadListProvider>
  );
}

function Screen() {
  const { entries, isConnected, open, send, stop } = useOpenThread();
  return (
    <>
      <button
        onClick={() => {
          open(threadId);
        }}
      >
        Open
      </button>
      <button
        onClick={() => {
          send('hi');
        }}
      >
        Send
      </button>
      <button onClick={stop}>Stop</button>
      <p>{isConnected ? 'Online' : 'Offline'}</p>
      <output>{entries.map((entry) => ('content' in entry ? entry.content : entry.role)).join(', ')}</output>
    </>
  );
}

const click = (name: string) => page.getByRole('button', { name }).click();

describe('open-thread-provider', () => {
  let sockets: FakeSocket[];
  let requests: PendingRequest[];

  /** The socket of that number, once the app has opened it. */
  async function socketAt(index: number): Promise<FakeSocket> {
    await expect.poll(() => sockets.length).toBe(index + 1);
    const socket = sockets[index];
    if (!socket) {
      throw new Error(`No socket ${String(index)}`);
    }
    return socket;
  }

  beforeEach(async () => {
    sockets = stubSocket();
    requests = stubApi();
    await render(<Screen />, { wrapper: Providers });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('tells the server which thread is open, and what to do in it', async () => {
    const socket = await socketAt(0);
    socket.accept();

    await click('Open');
    await click('Send');
    await click('Stop');

    expect(socket.commands).toEqual([
      { type: 'subscribe', threadId },
      { type: 'send', threadId, content: 'hi' },
      { type: 'stop', threadId }
    ]);
  });

  it('follows the open thread again after a reconnect', async () => {
    // Arrange
    const first = await socketAt(0);
    first.accept();
    await click('Open');

    // Act
    first.dropUntilRetry();
    await expect.element(page.getByText('Offline')).toBeVisible();
    const second = await socketAt(1);
    second.accept();

    // Assert
    await expect.element(page.getByText('Online')).toBeVisible();
    expect(second.commands).toEqual([{ type: 'subscribe', threadId }]);
  });

  it('keeps nothing back to send later while it is disconnected', async () => {
    // Arrange
    const socket = await socketAt(0);
    await click('Open');

    // Act
    await click('Send');
    socket.accept();

    // Assert
    await expect.element(page.getByText('Online')).toBeVisible();
    expect(socket.commands).toEqual([{ type: 'subscribe', threadId }]);
  });

  it('ignores an event it cannot read, and shows the next', async () => {
    // Arrange
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const socket = await socketAt(0);
    socket.accept();
    await click('Open');

    // Act
    socket.receiveRaw('{');
    socket.receiveRaw('{"type":"unheard_of"}');
    socket.receive({ type: 'message_delta', threadId, text: 'hello' });

    // Assert
    await expect.element(page.getByRole('status')).toHaveTextContent('hello');
    expect(log).toHaveBeenCalledTimes(2);
  });

  it.each<[string, ServerEvent, number]>([
    ['and again after a message of the user, which may title its thread', added('user'), 1],
    [
      'and again after the end of a turn',
      { type: 'turn_ended', threadId, outcome: 'completed', durationMs: 1000, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
      1
    ],
    ['and again after a thread was deleted', { type: 'thread_deleted', threadId }, 1],
    ['and again after a command was rejected, as its thread may be gone', { type: 'command_rejected', threadId, reason: 'Gone' }, 1],
    ['but not after a reply, which changes nothing in it', added('assistant'), 0]
  ])('loads the thread list when it connects, %s', async (_case, event, count) => {
    // Arrange
    const socket = await socketAt(0);
    expect(requests).toHaveLength(0);
    socket.accept();
    expect(requests.map(({ request }) => request)).toEqual(['GET /api/threads']);

    // Act
    socket.receive(event);

    // Assert
    expect(requests).toHaveLength(1 + count);
  });
});
