import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { PullRequest, PullRequestPush, ServerEvent, ThreadPullRequests } from '@cortex/protocol';

import {
  type ServerConnection,
  ServerConnectionContext,
  type ServerEventListener
} from '~/state/server-connection/server-connection.context';
import { useThreadPullRequests, useThreadPullRequestsActions } from '~/state/thread-pull-requests/thread-pull-requests.context';
import { ThreadPullRequestsProvider } from '~/state/thread-pull-requests/thread-pull-requests.provider';

import { type PendingRequest, projectOf, stubApi, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const { id: projectId } = projectOf(1, 'Webshop');
const [one, outside] = [{ ...threadOf(1, 'One'), projectId }, threadOf(3, 'Outside')];
const inRepository = { repository: 'api', githubName: 'acme/api', title: 'One' };
const wanted: PullRequestPush = { ...inRepository, pullRequestId: null, number: null, commit: 'a'.repeat(40), commitCount: 1 };
const of = (state: PullRequest['state']): ThreadPullRequests => ({
  opened: [{ ...inRepository, number: 7, url: 'https://github.com/acme/api/pull/7', state }],
  pushes: [],
  error: null
});

function PullRequests() {
  const { opened, error } = useThreadPullRequests();
  const { push } = useThreadPullRequestsActions();
  return (
    <>
      <p role="status">
        {opened.map(({ state }) => state).join(', ')} {error ?? 'fine'}
      </p>
      <button onClick={() => void push(wanted)}>Push</button>
    </>
  );
}

describe('thread-pull-requests-provider', () => {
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
        <StubContexts threads={{ threads: [one, outside] }} open={{ threadId, isConnected }}>
          <ThreadPullRequestsProvider>
            <PullRequests />
          </ThreadPullRequestsProvider>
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

  const route = `/api/threads/${one.id}/pull-requests`;

  it('reads them as a thread of a project is opened, after its turns, and as the user comes back to the page', async () => {
    const screen = await render(<Screen threadId={one.id} />);
    requests[0]?.answer(of('draft'));
    await expect.element(status).toHaveTextContent('draft fine');

    tell({
      type: 'turn_ended',
      threadId: one.id,
      outcome: 'completed',
      durationMs: 1,
      inputTokens: 0,
      cachedInputTokens: 0,
      cacheWriteInputTokens: 0,
      outputTokens: 0,
      seq: 1
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(asked()).toEqual([`GET ${route}`, `GET ${route}`, `GET ${route}`]);
    requests[2]?.answer(of('merged'));
    requests[1]?.answer(of('ready'));
    await expect.element(status).toHaveTextContent('merged fine');

    await screen.rerender(<Screen threadId={outside.id} />);
    await expect.element(status).toHaveTextContent('fine');
    expect(asked()).toHaveLength(3);
  });

  it('keeps them when they cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<Screen threadId={one.id} />);
    requests[0]?.answer(of('draft'));
    await expect.element(status).toHaveTextContent('draft fine');

    document.dispatchEvent(new Event('visibilitychange'));
    requests[1]?.answer({ message: 'No' }, 500);

    await expect.element(status).toHaveTextContent('draft Could not read the pull requests');
  });

  it('pushes what was shown, and reads them again also when that is refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<Screen threadId={one.id} />);
    requests[0]?.answer({ opened: [], pushes: [wanted], error: null });
    await page.getByRole('button', { name: 'Push' }).click();
    requests[1]?.answer({ message: 'The pull request has changed by now.' }, 409);

    await vi.waitFor(() => {
      expect(requests).toHaveLength(3);
    });
    requests[2]?.answer(of('ready'));

    await expect.element(status).toHaveTextContent('ready fine');
    expect(asked()[1]).toBe(`POST ${route}`);
    expect(requests[1]?.body).toBe(JSON.stringify({ repository: 'api', pullRequestId: null, commit: wanted.commit }));
  });
});
