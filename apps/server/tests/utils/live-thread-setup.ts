import { expect, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import { LiveThreadActor } from '../../src/actors/live-thread.actor.ts';
import type { Harness } from '../../src/models/harness.model.ts';
import { LiveThreadService } from '../../src/services/live-thread.service.ts';
import { fakeHarness } from './fake-harness.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import { type TestDb, createTestDb, seedThread } from './test-db.ts';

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

/** A thread on a fake Claude, followed by one client, with what it was told. */
export function setUp(start?: Harness['start']) {
  const daos = testDb();
  const thread = seedThread(daos);
  const { agents, harness } = fakeHarness();
  const statuses: string[] = [];
  const harnesses = new Map([[harness.id, start ? { ...harness, start } : harness]]);
  const liveThread = new LiveThreadActor(thread.id, new LiveThreadService(daos), { harnesses, workspace: fakeWorkspace() });
  liveThread.onStatusChange(() => statuses.push(liveThread.status));
  const events: ServerEvent[] = [];
  liveThread.subscribe((event) => events.push(event));
  const lastEventIs = (type: ServerEvent['type']) =>
    vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe(type);
    });
  const messagesOf = (threadId: string) => daos.threadMessageDao.listByThread({ threadId });
  return { agents, daos, threadId: thread.id, events, lastEventIs, liveThread, messagesOf, statuses };
}

/** What a client that opens the thread now is told. */
export function opened(liveThread: LiveThreadActor): ServerEvent | undefined {
  const events: ServerEvent[] = [];
  const subscriber = (event: ServerEvent): void => {
    events.push(event);
  };
  liveThread.subscribe(subscriber);
  liveThread.unsubscribe(subscriber);
  return events[0];
}
