import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { pathOfThread } from '~/paths';
import { routes } from '~/router';

import { stubSocket } from '../utils/fake-socket';
import { renderRoutes } from '../utils/render-routes';
import { pickForRow } from '../utils/row-menu';
import { type PendingRequest, bothHarnesses, claude, stubApi, threadOf } from '../utils/stub-api';

/** Answers the request that deletes a thread, once it is made. */
const answerDelete = async (requests: readonly PendingRequest[]): Promise<void> => {
  const find = () => requests.find(({ request }) => request.startsWith('DELETE'));
  await expect.poll(find).toBeDefined();
  find()?.answer();
};

const confirmDelete = () => page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

describe('app', () => {
  // Unmounted before the real WebSocket is back: a URL event the browser fires late would have it send through a fake one.
  afterEach(async () => {
    await cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens on the welcome screen, with no server to answer', async () => {
    await renderRoutes(routes);

    await expect.element(page.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'New Thread' })).toBeVisible();
  });

  it.each([
    ['a page it does not have', '#/settings/theme', 'Page not found', { link: 'Go to the start', to: 'Welcome to Cortex' }],
    ['a thread no id can be of', '#/threads/plans', 'Thread not found', { link: 'Go to the start', to: 'Welcome to Cortex' }],
    ['a project there is not', '#/projects/nobody', 'Project not found', { link: 'Go to the start', to: 'Welcome to Cortex' }],
    ['an agent there is not', '#/agents/nobody', 'Agent not found', { link: 'See all agents', to: 'Agents' }],
    ['a skill there is not', '#/skills/nobody', 'Skill not found', { link: 'See all skills', to: 'Skills' }],
    ['an MCP server there is not', '#/mcp-servers/nobody', 'MCP server not found', { link: 'See all MCP servers', to: 'MCP servers' }]
  ])('says that it cannot find %s, and leads on', async (_case, hash, title, { link, to }) => {
    // Arrange
    const requests = stubApi();
    const sockets = stubSocket();
    window.history.replaceState(null, '', hash);
    await renderRoutes(routes);
    await expect.poll(() => sockets.length).toBe(1);
    sockets[0]?.accept();
    const answer = async (path: string, body: unknown): Promise<void> => {
      const find = () => requests.find(({ request }) => request === `GET ${path}`);
      await expect.poll(find).toBeDefined();
      find()?.answer(body);
    };
    await answer('/api/agents', [claude]);
    await answer('/api/harnesses', bothHarnesses);
    await answer('/api/projects', []);
    await answer('/api/skills', []);
    await answer('/api/mcp-servers', []);
    await answer('/api/access-tokens', []);

    // Act and assert
    await expect.element(page.getByRole('heading', { name: title })).toBeVisible();
    expect(window.location.hash).toBe(hash);
    await page.getByRole('link', { name: link }).click();
    await expect.element(page.getByRole('heading', { name: to, exact: true })).toBeVisible();
  });

  it('says that it failed to start, with why, and can be left for the start', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockReturnValue();
    const cookie = vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
      throw new Error('No cookies here');
    });

    // Act and assert
    await renderRoutes(routes);
    await expect.element(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    await expect.element(page.getByText('No cookies here')).toBeVisible();
    cookie.mockRestore();
    await page.getByRole('link', { name: 'Go to the start' }).click();
    await expect.element(page.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
  });

  it('keeps the sidebar beside a page that fails', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const Broken = () => {
      throw new Error('Broken');
    };
    const [app] = routes;
    const pages = app?.children?.[0];

    await renderRoutes([{ ...app, index: false, children: [{ ...pages, index: false, children: [{ path: '*', element: <Broken /> }] }] }]);

    await expect.element(page.getByRole('img', { name: /dizzy brain/ })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'New Thread', exact: true })).toBeVisible();
  });

  it('says that the server does not have the thread a link names', async () => {
    // Arrange
    stubApi();
    const sockets = stubSocket();
    const { id: threadId } = threadOf(1, 'Plans');
    window.history.replaceState(null, '', `#${pathOfThread(threadId)}`);
    await renderRoutes(routes);
    await expect.poll(() => sockets.length).toBe(1);
    sockets[0]?.accept();
    await expect.poll(() => sockets[0]?.sent).toEqual([{ type: 'subscribe', threadId }]);

    // Act
    sockets[0]?.receive({ type: 'command_rejected', threadId, commandId: crypto.randomUUID(), reason: 'Thread not found' });

    // Assert
    await expect.element(page.getByRole('heading', { name: 'Thread not found' })).toBeVisible();
    expect(page.getByRole('textbox', { name: 'Message' }).elements()).toHaveLength(0);
  });

  it('opens the threads again with Back and Forward, but not one that was deleted', async () => {
    // Arrange
    const requests = stubApi();
    await renderRoutes(routes);
    const heading = (name: string) => expect.element(page.getByRole('heading', { name })).toBeVisible();
    for (const [index, title] of ['Plans', 'Notes', 'Ideas'].entries()) {
      await page.getByRole('button', { name: 'New Thread', exact: true }).click();
      requests[index]?.answer(threadOf(index, title));
      await heading(title);
    }

    // Act and assert
    window.history.back();
    await heading('Notes');
    window.history.forward();
    await heading('Ideas');
    await pickForRow('Ideas', 'Delete');
    await confirmDelete();
    await answerDelete(requests);
    await heading('Welcome to Cortex');
    window.history.back();
    await heading('Notes');
  });

  it('adds nothing to the history when the open thread is opened again', async () => {
    const requests = stubApi();
    await renderRoutes(routes);
    await page.getByRole('button', { name: 'New Thread', exact: true }).click();
    requests[0]?.answer(threadOf(1, 'Plans'));
    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();

    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    window.history.back();

    await expect.element(page.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
  });

  it('starts with the sidebar closed when it was left so', async () => {
    document.cookie = 'sidebar_state=false';
    try {
      await renderRoutes(routes);

      await expect.element(page.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
      await expect.element(page.getByRole('button', { name: 'New Thread' })).not.toBeInViewport();
    } finally {
      document.cookie = 'sidebar_state=; max-age=0';
    }
  });

  it.each(['Agents', 'Skills', 'MCP servers', 'Settings'])('goes from a thread to the %s and back', async (name) => {
    const requests = stubApi();
    await renderRoutes(routes);
    await page.getByRole('button', { name: 'New Thread', exact: true }).click();
    requests[0]?.answer(threadOf(1, 'Plans'));
    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();

    const link = page.getByRole('link', { name });
    await link.click();
    await expect.element(page.getByRole('heading', { name })).toBeVisible();
    await expect.element(link).toHaveAttribute('aria-current', 'page');
    window.history.back();

    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  });

  it('keeps the layout from one page to the next, with what was typed in it', async () => {
    stubApi();
    await renderRoutes(routes);
    const search = page.getByRole('searchbox', { name: 'Search threads' });
    await search.fill('plans');

    await page.getByRole('link', { name: 'Agents' }).click();
    await expect.element(page.getByRole('heading', { name: 'Agents' })).toBeVisible();
    window.history.back();
    await expect.element(page.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();

    // Mounted again, the sidebar would have lost it.
    await expect.element(search).toHaveValue('plans');
  });

  it('leaves the thread opened while another was being deleted', async () => {
    // Arrange
    const requests = stubApi();
    await renderRoutes(routes);
    for (const [index, title] of ['Plans', 'Notes'].entries()) {
      await page.getByRole('button', { name: 'New Thread', exact: true }).click();
      requests[index]?.answer(threadOf(index, title));
      await expect.element(page.getByRole('heading', { name: title })).toBeVisible();
    }

    // Act
    await pickForRow('Notes', 'Delete');
    await confirmDelete();
    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    await answerDelete(requests);
    await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).not.toBeInTheDocument();

    // Assert
    // Long enough for the late answer to have closed it.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(page.getByRole('heading', { name: 'Plans' }).elements()).toHaveLength(1);
  });

  it('puts a message the server refuses back in the box, before what was written since', async () => {
    // Arrange
    const plans = threadOf(1, 'Plans');
    stubApi();
    const sockets = stubSocket();
    window.history.replaceState(null, '', `#${pathOfThread(plans.id)}`);
    await renderRoutes(routes);
    await expect.poll(() => sockets.length).toBe(1);
    const [socket] = sockets;
    socket?.accept();
    socket?.receive({
      type: 'subscribed',
      threadId: plans.id,
      messages: [],
      turns: [],
      toolCalls: [],
      isWorking: false,
      partialReply: null,
      queuedMessages: []
    });
    const input = page.getByRole('textbox', { name: 'Message' });
    /** Refuses the last message sent, by the id of its send. */
    const refuse = () => {
      const sent = socket?.commands.findLast(({ type }) => type === 'send');
      socket?.receive({ type: 'command_rejected', threadId: plans.id, commandId: sent?.commandId ?? null, reason: 'That agent is gone.' });
    };

    // Act and assert
    await input.fill('list files');
    await userEvent.keyboard('{Enter}');
    await expect.element(input).toHaveValue('');
    refuse();
    await expect.element(input).toHaveValue('list files');
    await expect.element(page.getByRole('alert')).toHaveTextContent('That agent is gone.');
    await userEvent.keyboard('{Enter}');
    await expect.element(input).toHaveValue('');
    await input.fill('and sort them');
    refuse();
    await expect.element(input).toHaveValue('list files\n\nand sort them');
    expect(socket?.commands.filter(({ type }) => type === 'send')).toHaveLength(2);
  });
});
