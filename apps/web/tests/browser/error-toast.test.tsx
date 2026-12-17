import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { AGENTS_PATH, pathOfAgent } from '~/lib/agent-route';
import { pathOfEnvironment } from '~/lib/environment-route';
import { routes } from '~/routes';

import { type FakeSocket, stubSocket } from '../utils/fake-socket';
import { renderRoutes } from '../utils/render-routes';
import {
  type PendingRequest,
  agentOf,
  bothHarnesses,
  claude,
  defaultEnvironment,
  environmentOf,
  stubApi,
  threadOf
} from '../utils/stub-api';

const plans = threadOf(1, 'Plans');
const writer = agentOf(3, 'Writer');
const shop = { ...environmentOf(2, 'Shop'), setupStatus: 'failed' as const, setupError: 'npm is not there' };
const LISTS = {
  'GET /api/threads': [plans],
  'GET /api/agents': [claude, writer],
  'GET /api/harnesses': bothHarnesses,
  'GET /api/environments': [defaultEnvironment, shop]
};

const modifier = navigator.userAgent.includes('Mac') ? 'Meta' : 'Control';
const button = (name: string) => page.getByRole('button', { name, exact: true });
// A screen reader is told at once, apart from the toast itself.
const alert = page.getByRole('alert');
/** The toasts themselves, which roles do not find while they are not focused. */
const toasts = () => document.querySelectorAll('[data-slot=toast]');

describe('error-toast', () => {
  let sockets: FakeSocket[];
  let requests: PendingRequest[];

  /** Answers the requests like it that were not answered yet, once there is one. */
  const answer = async (request: string, body?: unknown, status?: number): Promise<void> => {
    await expect.poll(() => requests.some((pending) => pending.request === request)).toBe(true);
    const asked = requests.filter((pending) => pending.request === request);
    requests = Object.assign(
      requests,
      requests.map((pending) => (asked.includes(pending) ? { ...pending, request: `answered ${request}` } : pending))
    );
    asked.forEach((pending) => {
      pending.answer(body, status);
    });
  };
  const fail = (request: string) => answer(request, { status: 'error', message: 'Internal Server Error' }, 500);

  const answerLists = async (): Promise<void> => {
    for (const [request, body] of Object.entries(LISTS)) {
      await answer(request, body);
    }
  };
  const failLists = async (): Promise<void> => {
    for (const request of Object.keys(LISTS)) {
      await fail(request);
    }
  };

  /** Opens the app on the page, connected. */
  const start = async (path: string): Promise<void> => {
    window.history.replaceState(null, '', `#${path}`);
    await renderRoutes(routes);
    await expect.poll(() => sockets.length).toBe(1);
    sockets[0]?.accept();
  };

  beforeEach(() => {
    vi.spyOn(console, 'error').mockReturnValue();
    sockets = stubSocket();
    requests = stubApi();
  });
  // Unmounted before the real WebSocket is back: a URL event the browser fires late would have it send through a fake one.
  afterEach(async () => {
    await cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await page.viewport(1280, 720);
  });

  it('says that a setup could not be tried again, on the page where it was asked for', async () => {
    await start(pathOfEnvironment(shop.id));
    await answerLists();

    await button('Try again').click();
    await fail(`POST /api/environments/${shop.id}/setup`);

    await expect.poll(() => toasts().length).toBe(1);
    expect(toasts()[0]).toHaveTextContent('Could not set up the environment');
  });

  it('says that a thread could not be created, also on a phone, where the sidebar is closed', async () => {
    await page.viewport(390, 844);
    await start('/');
    await answerLists();

    await userEvent.keyboard(`{${modifier}>}{Shift>}o{/Shift}{/${modifier}}`);
    await fail('POST /api/threads');

    await expect.element(alert).toHaveTextContent('Could not create a thread');
    await page.elementLocator(document.body).getByLabelText('Close toast').click();
    await expect.poll(() => toasts().length).toBe(0);
  });

  it('says that a thread could not be deleted, and keeps it', async () => {
    await start('/');
    await answerLists();

    await button('Delete Plans').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await fail(`DELETE /api/threads/${plans.id}`);

    await expect.element(alert).toHaveTextContent('Could not delete the thread');
    await expect.element(button('Plans')).toBeVisible();
  });

  it('says that an agent could not be deleted, and not in the page of another', async () => {
    await start(pathOfAgent(writer.id));
    await answerLists();

    await button('Delete agent').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await fail(`DELETE /api/agents/${writer.id}`);

    await expect.element(alert).toHaveTextContent('Could not delete the agent');
    window.location.hash = `#${AGENTS_PATH}`;
    await expect.element(page.getByRole('heading', { name: 'Agents', exact: true })).toBeVisible();
    expect(page.getByRole('main').getByText('Could not delete the agent').elements()).toHaveLength(0);
  });

  it('says why an environment could not be archived', async () => {
    await start(pathOfEnvironment(shop.id));
    await answerLists();

    await button('Archive environment').click();
    await button('Archive').click();
    await answer(`PATCH /api/environments/${shop.id}`, { status: 'error', message: 'It is gone' }, 404);

    await expect.poll(() => toasts().length).toBe(1);
    expect(toasts()[0]).toHaveTextContent('It is gone');
  });

  it('says once that the lists could not be refreshed, however many, and tries again', async () => {
    // Arrange
    await start('/');
    await answerLists();
    await expect.element(button('Plans')).toBeVisible();

    // Act and assert
    sockets[0]?.receive({ type: 'connected' });
    await failLists();
    await expect.element(alert.getByText('Could not refresh the lists')).toBeInTheDocument();
    expect(toasts()).toHaveLength(1);
    await expect.element(button('Plans')).toBeVisible();
    await page.getByText('Retry').click();
    await answer('GET /api/threads', [threadOf(2, 'Notes')]);
    await answer('GET /api/agents', [claude]);
    await answer('GET /api/harnesses', bothHarnesses);
    await answer('GET /api/environments', [defaultEnvironment]);
    await expect.element(button('Notes')).toBeVisible();
    await expect.poll(() => toasts().length).toBe(0);
  });

  it('says in its place, and not in a toast, that a list was never loaded, and tries again', async () => {
    await start('/');
    await failLists();

    await expect.element(alert.getByText('Could not load the threads')).toBeInTheDocument();
    expect(toasts()).toHaveLength(0);
    await button('Retry').click();
    await answer('GET /api/threads', [plans]);

    await expect.element(button('Plans')).toBeVisible();
    expect(alert.elements()).toHaveLength(0);
  });
});
