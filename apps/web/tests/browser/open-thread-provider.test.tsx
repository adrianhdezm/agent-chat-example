import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { ModelId, ServerEvent } from '@cortex/protocol';

import { pathOfThread } from '~/paths';
import { AgentListProvider } from '~/state/agent-list/agent-list.provider';
import { useOpenThread, useOpenThreadActions, useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { OpenThreadProvider } from '~/state/open-thread/open-thread.provider';
import { ServerConnectionProvider } from '~/state/server-connection/server-connection.provider';
import { ThreadListProvider } from '~/state/thread-list/thread-list.provider';

import { type FakeSocket, stubSocket } from '../utils/fake-socket';
import { putInSight } from '../utils/page-sight';
import { renderRoutes } from '../utils/render-routes';
import { type PendingRequest, bothHarnesses, claude, codex, stubApi, threadOf } from '../utils/stub-api';

const { id: threadId } = threadOf(1, 'Plans');

const reply: ServerEvent = {
  type: 'message_added',
  threadId,
  message: {
    id: '00000000-0000-4000-8000-000000000001',
    threadId,
    role: 'assistant',
    content: 'hi',
    files: [],
    seq: 1,
    commandId: null,
    model: null,
    effort: null,
    createdAt: '2026-01-01T00:00:00.000Z'
  }
};

/** A message of the user's that the thread holds. */
const messageId = '00000000-0000-4000-8000-000000000002';

/** The `send` of a message that waits for the agent's turn to end. */
const waitingId = '00000000-0000-4000-8000-000000000003';

function Screen() {
  const { entries, isConnected, editedMessage } = useOpenThread();
  const { open, send, stop, rewind, updateSkills, chooseAgent, chooseModel, sendNow, unqueue, editQueued } = useOpenThreadActions();
  return (
    <>
      <button
        onClick={() => {
          sendNow(waitingId);
        }}
      >
        Send now
      </button>
      <button
        onClick={() => {
          unqueue(waitingId);
        }}
      >
        Remove
      </button>
      <button
        onClick={() => {
          editQueued(waitingId);
        }}
      >
        Edit
      </button>
      <p>Editing: {editedMessage?.content ?? 'nothing'}</p>
      <button
        onClick={() => {
          rewind(messageId);
        }}
      >
        Rewind
      </button>
      <button onClick={updateSkills}>Update skills</button>
      <button
        onClick={() => {
          send('hi again', { rewindTo: messageId });
        }}
      >
        Say instead
      </button>
      {(['claude-fable-5-2', 'gpt-6.2-sol'] satisfies ModelId[]).map((model) => (
        <button
          key={model}
          onClick={() => {
            chooseModel(model);
          }}
        >
          {model}
        </button>
      ))}
      <button
        onClick={() => {
          chooseAgent(codex.id);
        }}
      >
        Codex
      </button>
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

let layoutRenders = 0;

/** Reads what the layout's sidebar does, and counts how often it is drawn. */
function Layout() {
  const { threadId } = useOpenThreadSummary();
  useOpenThreadActions();
  // After every render, and only then: counting in the render itself would be a side effect React may repeat.
  useEffect(() => {
    layoutRenders += 1;
  });
  return <p>Open: {threadId ?? 'none'}</p>;
}

const routes = [
  {
    path: '*',
    element: (
      <ServerConnectionProvider>
        <ThreadListProvider>
          <AgentListProvider>
            <OpenThreadProvider>
              <Layout />
              <Screen />
            </OpenThreadProvider>
          </AgentListProvider>
        </ThreadListProvider>
      </ServerConnectionProvider>
    )
  }
];

const click = (name: string) => page.getByRole('button', { name }).click();

/** The socket of that number, once the app has opened it. */
async function socketAtOf(sockets: FakeSocket[], index: number): Promise<FakeSocket> {
  await expect.poll(() => sockets.length).toBe(index + 1);
  const socket = sockets[index];
  if (!socket) {
    throw new Error(`No socket ${String(index)}`);
  }
  return socket;
}

/** Opens the thread, and waits until the server is asked for it: it says nothing of it before. */
async function openThread(socket: FakeSocket): Promise<void> {
  await click('Open');
  await expect.poll(() => socket.sent).toContainEqual({ type: 'subscribe', threadId });
}

describe('open-thread-provider', () => {
  let sockets: FakeSocket[];
  let requests: PendingRequest[];

  const socketAt = (index: number) => socketAtOf(sockets, index);

  beforeEach(async () => {
    sockets = stubSocket();
    requests = stubApi();
    await renderRoutes(routes);
  });
  // Unmounted before the real WebSocket is back: a URL event the browser fires late would have it send through a fake one.
  afterEach(async () => {
    await cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('tells the server which thread is open, and what to do in it', async () => {
    const socket = await socketAt(0);
    socket.accept();

    await openThread(socket);
    await click('Send');
    await click('Stop');
    await click('Rewind');
    await click('Say instead');
    await click('Update skills');

    expect(socket.sent).toEqual([
      { type: 'subscribe', threadId },
      { type: 'send', threadId, content: 'hi' },
      { type: 'stop', threadId },
      { type: 'rewind', threadId, messageId },
      { type: 'send', threadId, content: 'hi again', rewindTo: messageId },
      { type: 'update_skills', threadId }
    ]);
    expect(new Set(socket.commands.map(({ commandId }) => commandId)).size).toBe(6);
  });

  it('tells the server when the page goes out of sight and is back, also as it follows the thread again', async () => {
    const socket = await socketAt(0);
    socket.accept();
    await openThread(socket);

    putInSight(false);
    await expect.poll(() => socket.sent.at(-1)).toEqual({ type: 'look', threadId, isLooking: false });
    putInSight(true);
    await expect.poll(() => socket.sent.at(-1)).toEqual({ type: 'look', threadId, isLooking: true });
    putInSight(false);
    await expect.poll(() => socket.sent.at(-1)).toEqual({ type: 'look', threadId, isLooking: false });
    socket.dropUntilRetry();
    const next = await socketAt(1);
    next.accept();

    await expect.poll(() => next.sent).toEqual([{ type: 'subscribe', threadId, isLooking: false }]);
  });

  it('says that nobody looks at the thread any more once another page is opened, before the browser tab is left', async () => {
    const socket = await socketAt(0);
    socket.accept();
    await openThread(socket);

    window.location.hash = '#/settings';
    await expect.poll(() => socket.sent.at(-1)).toEqual({ type: 'look', threadId, isLooking: false });
    window.history.back();

    await expect.poll(() => socket.sent.at(-1)).toEqual({ type: 'subscribe', threadId });
  });

  it('asks the server to send a message that waits now, or to take it out, and edits one only once the server says it is out', async () => {
    // Arrange
    const socket = await socketAt(0);
    socket.accept();
    await openThread(socket);
    socket.receive({
      type: 'subscribed',
      threadId,
      messages: [],
      turns: [],
      toolCalls: [],
      isWorking: true,
      partialReply: null,
      queuedMessages: [{ content: 'And the plan?', files: [], commandId: waitingId, isNext: false }]
    });

    // Act
    await click('Send now');
    await click('Remove');
    await click('Edit');
    const asked = page.getByText('Editing: nothing').query() !== null;
    socket.receive({ type: 'queue_changed', threadId, queuedMessages: [] });

    // Assert
    await expect.element(page.getByText('Editing: And the plan?')).toBeVisible();
    expect(asked).toBe(true);
    expect(socket.sent.slice(1)).toEqual([
      { type: 'send_now', threadId, sendId: waitingId },
      { type: 'unqueue', threadId, sendId: waitingId },
      { type: 'unqueue', threadId, sendId: waitingId, keepFiles: true }
    ]);
  });

  it.each([
    ['sends the agent chosen with the first message only', [claude, codex], { agentId: codex.id }],
    ['does not send an agent that was deleted since it was chosen', [claude], {}]
  ])('%s', async (_case, agents, chosen) => {
    // Arrange
    const socket = await socketAt(0);
    socket.accept();
    const answer = (path: string, body: unknown) => {
      requests.find(({ request }) => request === `GET ${path}`)?.answer(body);
    };
    answer('/api/agents', agents);
    answer('/api/harnesses', bothHarnesses);
    await openThread(socket);
    socket.receive({
      type: 'subscribed',
      threadId,
      messages: [],
      turns: [],
      toolCalls: [],
      isWorking: false,
      partialReply: null,
      queuedMessages: []
    });

    // Act
    await click('Codex');
    await click('Send');
    const [first] = socket.commands.filter(({ type }) => type === 'send');
    socket.receive({ ...reply, message: { ...reply.message, role: 'user', content: 'hi', commandId: first?.commandId ?? null } });
    await expect.element(page.getByRole('status')).toHaveTextContent('hi');
    await click('Send');

    // Assert
    expect(socket.sent.filter(({ type }) => type === 'send')).toEqual([
      { type: 'send', threadId, content: 'hi', ...chosen },
      { type: 'send', threadId, content: 'hi' }
    ]);
  });

  it.each([
    ['sends the model chosen with every message', 'claude-fable-5-2', { model: 'claude-fable-5-2' }],
    ['does not send a model of another harness than the thread runs on', 'gpt-6.2-sol', {}]
  ])('%s', async (_case, model, chosen) => {
    // Arrange
    const socket = await socketAt(0);
    socket.accept();
    requests.find(({ request }) => request === 'GET /api/threads')?.answer([threadOf(1, 'Plans')]);
    await openThread(socket);

    // Act
    await click(model);
    await click('Send');
    const [first] = socket.commands.filter(({ type }) => type === 'send');
    socket.receive({ ...reply, message: { ...reply.message, role: 'user', content: 'hi', commandId: first?.commandId ?? null } });
    await expect.element(page.getByRole('status')).toHaveTextContent('hi');
    await click('Send');

    // Assert
    expect(socket.sent.filter(({ type }) => type === 'send')).toEqual([
      { type: 'send', threadId, content: 'hi', ...chosen },
      { type: 'send', threadId, content: 'hi', ...chosen }
    ]);
  });

  it('follows the open thread again after a reconnect', async () => {
    // Arrange
    const first = await socketAt(0);
    first.accept();
    await openThread(first);

    // Act
    first.dropUntilRetry();
    await expect.element(page.getByText('Offline')).toBeVisible();
    const second = await socketAt(1);
    second.accept();

    // Assert
    await expect.element(page.getByText('Online')).toBeVisible();
    expect(second.sent).toEqual([{ type: 'subscribe', threadId }]);
  });

  it('keeps nothing back to send later while it is disconnected', async () => {
    // Arrange
    const socket = await socketAt(0);
    await click('Open');
    await expect.poll(() => window.location.hash).toBe(`#${pathOfThread(threadId)}`);

    // Act
    await click('Send');
    socket.accept();

    // Assert
    await expect.element(page.getByText('Online')).toBeVisible();
    expect(socket.sent).toEqual([{ type: 'subscribe', threadId }]);
  });

  it('draws what reads only which thread is open, and the actions, no more while a reply is written', async () => {
    // Arrange
    const socket = await socketAt(0);
    socket.accept();
    await openThread(socket);
    // The first piece of a reply makes it a thread with messages, which changes what `send` sends.
    socket.receive({ type: 'message_delta', threadId, text: 'Once' });
    await expect.element(page.getByRole('status')).toHaveTextContent('Once');
    const before = layoutRenders;

    // Act
    socket.receive({ type: 'message_delta', threadId, text: ' upon' });
    socket.receive({ type: 'message_delta', threadId, text: ' a time' });

    // Assert
    await expect.element(page.getByRole('status')).toHaveTextContent('Once upon a time');
    await expect.element(page.getByText(`Open: ${threadId}`)).toBeVisible();
    expect(layoutRenders).toBe(before);
  });

  it('ignores an event it cannot read, and shows the next', async () => {
    // Arrange
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const socket = await socketAt(0);
    socket.accept();
    await openThread(socket);

    // Act
    socket.receiveRaw('{');
    socket.receiveRaw('{"type":"unheard_of"}');
    socket.receive({ type: 'message_delta', threadId, text: 'hello' });

    // Assert
    await expect.element(page.getByRole('status')).toHaveTextContent('hello');
    expect(log).toHaveBeenCalledTimes(2);
  });

  it.each<[string, ServerEvent, number]>([
    ['and again when the server says it changed', { type: 'threads_changed' }, 1],
    [
      'and again after a command was rejected, as its thread may be gone',
      { type: 'command_rejected', threadId, commandId: null, reason: 'Gone' },
      1
    ],
    ['but not after a reply, which changes nothing in it', reply, 0]
  ])('loads the thread list when it connects, %s', async (_case, event, count) => {
    // Arrange
    const of = (path: string) => requests.filter(({ request }) => request === `GET ${path}`);
    const socket = await socketAt(0);
    expect(requests).toHaveLength(0);
    socket.accept();
    expect(of('/api/threads')).toHaveLength(1);

    // Act
    socket.receive(event);

    // Assert
    expect(of('/api/threads')).toHaveLength(1 + count);
    // Those change on their own.
    expect(of('/api/agents')).toHaveLength(1);
  });
  it('puts the thread it opens in the URL', async () => {
    (await socketAt(0)).accept();

    await click('Open');

    await expect.poll(() => window.location.hash).toBe(`#${pathOfThread(threadId)}`);
  });

  it('opens the thread a link names', async () => {
    const socket = await socketAt(0);
    socket.accept();

    window.location.hash = `#${pathOfThread(threadId)}`;

    await expect.poll(() => socket.sent).toEqual([{ type: 'subscribe', threadId }]);
  });

  it('takes a thread that was deleted elsewhere out of the URL', async () => {
    // Arrange
    const socket = await socketAt(0);
    socket.accept();
    await openThread(socket);

    // Act
    socket.receive({ type: 'thread_deleted', threadId });

    // Assert
    await expect.poll(() => window.location.hash).toBe('#/');
  });
});

describe('open-thread-provider after a refresh', () => {
  afterEach(async () => {
    await cleanup();
    vi.unstubAllGlobals();
  });

  it('opens the thread the URL names', async () => {
    // Arrange
    window.history.replaceState(null, '', `#${pathOfThread(threadId)}`);
    const sockets = stubSocket();
    stubApi();

    // Act
    await renderRoutes(routes);
    const socket = await socketAtOf(sockets, 0);
    socket.accept();

    // Assert
    await expect.poll(() => socket.sent).toEqual([{ type: 'subscribe', threadId }]);
  });
});
