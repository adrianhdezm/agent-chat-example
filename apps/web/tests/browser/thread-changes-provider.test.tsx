import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { ServerEvent } from '@cortex/protocol';

import {
  type ServerConnection,
  ServerConnectionContext,
  type ServerEventListener
} from '~/state/server-connection/server-connection.context';
import { useThreadChanges, useThreadChangesActions } from '~/state/thread-changes/thread-changes.context';
import { ThreadChangesProvider } from '~/state/thread-changes/thread-changes.provider';

import { type PendingRequest, changedFileOf, projectOf, repositoryDiffOf, stubApi, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const { id: projectId } = projectOf(1, 'Webshop');
const [one, other, outside] = [{ ...threadOf(1, 'One'), projectId }, { ...threadOf(2, 'Other'), projectId }, threadOf(3, 'Outside')];
const of = (name: string) => [repositoryDiffOf(name, [changedFileOf('a.ts')])];
const turnEnded = (threadId: string): ServerEvent => ({
  type: 'turn_ended',
  threadId,
  outcome: 'completed',
  durationMs: 1,
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  seq: 1
});

const pullRequest = {
  id: '00000000-0000-4000-8000-000000000009',
  title: 'A title',
  body: '',
  githubName: 'acme/api',
  base: 'main',
  opened: null,
  commit: 'a'.repeat(40),
  unpushedCount: 1
};

function Changes() {
  const { status, diffs, isShown } = useThreadChanges();
  const { show, pushPullRequest } = useThreadChangesActions();
  return (
    <>
      <p role="status">
        {status}: {diffs.map(({ name }) => name).join(', ')} {isShown ? 'shown' : 'hidden'}
      </p>
      <button onClick={show}>Show</button>
      <button onClick={() => void pushPullRequest(pullRequest)}>Push</button>
    </>
  );
}

describe('thread-changes-provider', () => {
  let requests: PendingRequest[];
  let listeners: Set<ServerEventListener>;
  let connection: ServerConnection;
  beforeEach(() => {
    requests = stubApi();
    listeners = new Set();
    connection = {
      isConnected: true,
      sendCommand: () => undefined,
      listen: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      }
    };
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function Screen({ threadId, isConnected = true }: { readonly threadId: string; readonly isConnected?: boolean }) {
    return (
      <ServerConnectionContext value={connection}>
        <StubContexts threads={{ threads: [one, other, outside] }} open={{ threadId, isConnected }}>
          <ThreadChangesProvider>
            <Changes />
          </ThreadChangesProvider>
        </StubContexts>
      </ServerConnectionContext>
    );
  }
  const tell = (event: ServerEvent): void => {
    for (const listener of listeners) {
      listener(event);
    }
  };
  const status = page.getByRole('status');
  const asked = () => requests.map(({ request }) => request);

  it('reads them as a thread of a project is opened, after each of its turns, and as they are shown', async () => {
    const route = `GET /api/threads/${one.id}/diff`;
    await render(<Screen threadId={one.id} />);
    requests[0]?.answer(of('api'));
    await expect.element(status).toHaveTextContent('ready: api hidden');

    tell(turnEnded(other.id));
    tell(turnEnded(one.id));
    await page.getByRole('button', { name: 'Show' }).click();
    expect(asked()).toEqual([route, route, route]);

    // The last one asked for counts.
    requests[2]?.answer(of('newest'));
    requests[1]?.answer(of('older'));
    await expect.element(status).toHaveTextContent('ready: newest shown');
  });

  it('does not show those of the last thread in the next, and asks for none outside a project', async () => {
    const screen = await render(<Screen threadId={one.id} />);
    await screen.rerender(<Screen threadId={other.id} />);
    requests[0]?.answer(of('api'));
    await expect.element(status).toHaveTextContent('loading: hidden');
    requests[1]?.answer(of('web'));
    await expect.element(status).toHaveTextContent('ready: web hidden');

    await screen.rerender(<Screen threadId={outside.id} />);

    await expect.element(status).toHaveTextContent('loading: hidden');
    expect(asked()).toHaveLength(2);
  });

  it('keeps them when they cannot be read, and reads them again once it is connected again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const screen = await render(<Screen threadId={one.id} />);
    requests[0]?.answer(of('api'));
    await expect.element(status).toHaveTextContent('ready: api hidden');
    tell(turnEnded(one.id));
    requests[1]?.answer({ message: 'No' }, 500);
    await expect.element(status).toHaveTextContent('failed: api hidden');

    await screen.rerender(<Screen threadId={one.id} isConnected={false} />);
    await screen.rerender(<Screen threadId={one.id} />);

    await vi.waitFor(() => {
      expect(requests).toHaveLength(3);
    });
  });

  it('pushes a pull request, and reads them again also when that is refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<Screen threadId={one.id} />);
    requests[0]?.answer(of('api'));
    await page.getByRole('button', { name: 'Push' }).click();
    requests[1]?.answer({ message: 'There are new commits by now.' }, 409);

    await vi.waitFor(() => {
      expect(requests).toHaveLength(3);
    });
    requests[2]?.answer(of('newest'));

    await expect.element(status).toHaveTextContent('ready: newest hidden');
    expect(asked()[1]).toBe(`POST /api/threads/${one.id}/pull-requests/${pullRequest.id}/push`);
  });
});
