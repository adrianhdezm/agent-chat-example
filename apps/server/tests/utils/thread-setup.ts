import { expect, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import type { Harness } from '../../src/harness/harness.interface.ts';
import { HarnessService } from '../../src/harness/harness.service.ts';
import type { Workspace } from '../../src/thread/workspace.service.ts';
import { DEFAULT_MODELS, fakeHarness, noMcpAccess } from './fake-harness.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import { type TestDb, createTestDb, seedThread } from './test-db.ts';
import { type TestThread, startThreadServices } from './thread-services.ts';

/** The databases of the test that is running, closed after it. */
const databases: TestDb[] = [];

/** Closes the databases the test that ran opened; for its `afterEach`. */
export function closeTestDbs(): void {
  for (const daos of databases.splice(0)) {
    daos.close();
  }
}

export function testDb(): TestDb {
  const daos = createTestDb();
  databases.push(daos);
  return daos;
}

/**
 * A thread on a fake Claude, followed by one client unless `isAlone`, with what it was told. `start` stands in for the harness's,
 * `title` is the thread's own, and `workspace` a real one for a test that needs the disk.
 */
export function setUp({
  start,
  title,
  isAlone = false,
  workspace = fakeWorkspace()
}: { start?: Harness['start']; title?: string; isAlone?: boolean; workspace?: Workspace } = {}) {
  const daos = testDb();
  const thread = seedThread(daos, title);
  const { agents, harness } = fakeHarness();
  const available = {
    harnesses: new Map([[harness.id, start ? { ...harness, start } : harness]]),
    defaultHarness: harness.id,
    defaultModels: DEFAULT_MODELS
  };
  const harnesses = new HarnessService(daos.db, available, noMcpAccess);
  const services = startThreadServices(daos, { harnessService: harnesses, workspaceService: workspace });
  const liveThread = services.open(thread.id);
  const statuses: string[] = [];
  liveThread.onStatusChange(() => {
    // A thread that was deleted has none.
    if (services.threads.find(thread.id)) {
      statuses.push(liveThread.status);
    }
  });
  const events: ServerEvent[] = [];
  if (!isAlone) {
    liveThread.subscribe((event) => events.push(event));
  }
  const lastEventIs = (type: ServerEvent['type']) =>
    vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe(type);
    });
  const statusIs = (status: string) =>
    vi.waitFor(() => {
      expect(liveThread.status).toBe(status);
    });
  const messagesOf = (threadId: string) => daos.threadMessageDao.listByThread({ threadId });
  const { fileService } = services;
  return { agents, daos, fileService, threadId: thread.id, events, lastEventIs, statusIs, liveThread, messagesOf, statuses };
}

/** What a client that opens the thread now is told. */
export function opened(liveThread: TestThread): ServerEvent | undefined {
  const events: ServerEvent[] = [];
  const subscriber = (event: ServerEvent): void => {
    events.push(event);
  };
  liveThread.subscribe(subscriber);
  liveThread.unsubscribe(subscriber);
  return events[0];
}
