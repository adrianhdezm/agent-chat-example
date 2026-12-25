import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import type { ThreadStatus } from '@cortex/protocol';

import { ThreadAlerts } from '~/components/thread-alerts';
import { turnOnNotifications } from '~/helpers/notification.helper';

import { stubNotification } from '../utils/fake-notification';
import { putInSight } from '../utils/page-sight';
import { threadOf } from '../utils/stub-api';
import { type OpenThreadStub, StubContexts } from '../utils/stub-contexts';

/** The alerts, for two threads that are at what is given. */
function Screen({ statuses: [plans, notes], open }: { statuses: [ThreadStatus, ThreadStatus]; open?: Partial<OpenThreadStub> }) {
  const threads = [
    { ...threadOf(1, 'Plans'), status: plans },
    { ...threadOf(2, 'Notes'), status: notes }
  ];
  return (
    <StubContexts threads={{ threads }} open={open}>
      <ThreadAlerts />
    </StubContexts>
  );
}

describe('thread-alerts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('says in the title of the tab how many have finished unseen, while it is connected', async () => {
    const screen = await render(<Screen statuses={['finished', 'finished']} />);
    expect(document.title).toBe('(2) Cortex');

    await screen.rerender(<Screen statuses={['finished', 'working']} />);
    expect(document.title).toBe('(1) Cortex');

    await screen.rerender(<Screen statuses={['finished', 'working']} open={{ isConnected: false }} />);
    expect(document.title).toBe('Cortex');
  });

  it('notifies of one that finishes while the page is out of sight, and leads to it', async () => {
    // Arrange
    const notifications = stubNotification('default');
    await turnOnNotifications();
    const open = vi.fn();
    putInSight(false);
    const screen = await render(<Screen statuses={['working', 'finished']} open={{ open }} />);

    // Act
    await screen.rerender(<Screen statuses={['finished', 'finished']} open={{ open }} />);
    await screen.rerender(<Screen statuses={['finished', 'finished']} open={{ open }} />);

    // Assert
    expect(notifications.shown.map(({ title }) => title)).toEqual(['Notifications are on', 'Plans']);
    // Clicked late, it is for the page as it is by then.
    const openLater = vi.fn();
    await screen.rerender(<Screen statuses={['finished', 'finished']} open={{ open: openLater }} />);
    notifications.shown[1]?.onclick?.();
    expect(openLater.mock.calls).toEqual([[threadOf(1, 'Plans').id]]);
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ['while the page is in sight', true, true],
    ['when they are off', false, false]
  ])('does not notify %s', async (_case, isInSight, isOn) => {
    // Arrange
    const notifications = stubNotification('granted');
    if (isOn) {
      await turnOnNotifications();
    }
    const before = notifications.shown.length;
    putInSight(isInSight);
    const screen = await render(<Screen statuses={['working', 'waiting']} />);

    // Act
    await screen.rerender(<Screen statuses={['finished', 'waiting']} />);

    // Assert
    expect(notifications.shown).toHaveLength(before);
  });
});
