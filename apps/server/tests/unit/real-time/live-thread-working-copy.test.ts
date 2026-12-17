import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SetupStatus } from '@cortex/protocol';

import { turnEnded } from '../../utils/fake-agent.ts';
import { closeTestDbs, opened, setUp } from '../../utils/live-thread-setup.ts';

const app = { fullName: 'me/app', folder: 'app', mainBranch: 'main' };
const docs = { fullName: 'me/docs', folder: 'docs', mainBranch: 'main' };

/** A thread, and an environment with two repositories and a setup script. */
function setUpEnvironment(setupStatus: SetupStatus = 'ready') {
  const context = setUp();
  const { id: environmentId } = context.daos.environmentDao.create({
    name: 'Shop',
    folder: 'shop',
    repositories: [app, docs],
    setupScript: 'pnpm install',
    setupStatus
  });
  const workingCopyId = () => context.daos.threadDao.get({ id: context.threadId })?.workingCopyId ?? null;
  return { ...context, environmentId, workingCopyId };
}

describe('live-thread, its working copy', () => {
  afterEach(closeTestDbs);

  it('is made and set up with the first message, and its agent starts in it and is told of the repositories', async () => {
    // Arrange
    const { agents, environmentId, events, lastEventIs, liveThread, places, workingCopyId } = setUpEnvironment();

    // Act
    liveThread.send('hi', { environmentId });
    expect(opened(liveThread)).toMatchObject({ isWorking: true, isPreparing: true });
    await lastEventIs('preparing_ended');

    // Assert
    const at = `/workspace/shop/copies/${workingCopyId() ?? ''}`;
    expect(places.copied).toEqual([
      { to: `${at}/app`, branch: 'main' },
      { to: `${at}/docs`, branch: 'main' }
    ]);
    expect(places.scripts).toEqual([{ script: 'pnpm install', cwd: at, variables: {} }]);
    expect(agents[0]?.place.cwd).toBe(at);
    expect(agents[0]?.sent).toEqual(['hi']);
    expect(agents[0]?.profile.instructions).toContain('- docs, of me/docs, whose main branch is main');
    expect(events.map(({ type }) => type).slice(1)).toEqual(['message_added', 'turn_started', 'preparing_started', 'preparing_ended']);
    expect(opened(liveThread)).toMatchObject({ isPreparing: false });
  });

  it('is made once, and used by every message and session after', async () => {
    const { agents, environmentId, lastEventIs, liveThread, places } = setUpEnvironment();
    liveThread.send('one', { environmentId });
    await lastEventIs('preparing_ended');
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');
    agents[0]?.close();
    await lastEventIs('agent_failed');

    liveThread.send('two');

    expect(places.copied).toHaveLength(2);
    expect(agents[1]?.place).toEqual(agents[0]?.place);
  });

  it('starts on a branch that exists, in the repositories that have it', async () => {
    const { environmentId, lastEventIs, liveThread, places } = setUpEnvironment();

    liveThread.send('hi', { environmentId, branch: 'feat/one' });
    await lastEventIs('preparing_ended');

    expect(places.copied.map(({ branch }) => branch)).toEqual(['feat/one', 'main']);
    expect(liveThread.send('more', { branch: 'feat/two' })).toBe('This thread has its branch already. Ask its agent to change it.');
  });

  it('is tried again with the next message when it fails, and the agent gets both', async () => {
    // Arrange
    const { agents, environmentId, events, lastEventIs, liveThread, places, workingCopyId } = setUpEnvironment();
    places.scriptResult = { isOk: false, output: 'ERR_PNPM_NO_LOCKFILE' };

    // Act
    liveThread.send('one', { environmentId });
    await lastEventIs('agent_failed');
    const failed = { message: events.at(-1), status: liveThread.status, copy: workingCopyId() };
    places.scriptResult = { isOk: true, output: '' };
    liveThread.send('two');
    await lastEventIs('preparing_ended');

    // Assert
    expect(failed).toMatchObject({
      message: { message: 'The setup script failed.\nERR_PNPM_NO_LOCKFILE\n\nYour next message tries again.' },
      status: 'waiting',
      copy: null
    });
    expect(places.removed).toHaveLength(1);
    expect(agents).toHaveLength(1);
    expect(agents[0]?.sent).toEqual(['one\n\ntwo']);
    expect(events.map(({ type }) => type)).not.toContain('agent_reset');
  });

  it('can be stopped while it is made, which leaves nothing, and lets a message that waited go on', async () => {
    // Arrange
    const { agents, environmentId, events, lastEventIs, liveThread, places, workingCopyId } = setUpEnvironment();
    const gate = Promise.withResolvers<undefined>();
    places.scriptGate = gate.promise;
    liveThread.send('one', { environmentId });
    await vi.waitFor(() => {
      expect(places.scripts).toHaveLength(1);
    });

    // Act
    await liveThread.stop();
    gate.resolve(undefined);
    await lastEventIs('turn_ended');

    // Assert
    expect(events.at(-1)).toMatchObject({ outcome: 'stopped' });
    expect(workingCopyId()).toBeNull();
    expect(places.removed).toHaveLength(1);
    expect(agents).toHaveLength(0);
  });

  it('is not left behind by a thread that closes while it is made', async () => {
    const { agents, environmentId, liveThread, places } = setUpEnvironment();
    const gate = Promise.withResolvers<undefined>();
    places.scriptGate = gate.promise;
    liveThread.send('one', { environmentId });
    await vi.waitFor(() => {
      expect(places.scripts).toHaveLength(1);
    });

    liveThread.closeAsDeleted();
    gate.resolve(undefined);

    await vi.waitFor(() => {
      expect(places.removed).toHaveLength(1);
    });
    expect(agents).toHaveLength(0);
  });

  it('shows the branch its agent went to once the turn ends', async () => {
    const { agents, daos, environmentId, lastEventIs, liveThread, places, statuses, workingCopyId } = setUpEnvironment();
    const branch = () => daos.workingCopyDao.get({ id: workingCopyId() ?? '' })?.branch;
    liveThread.send('hi', { environmentId });
    await lastEventIs('preparing_ended');
    expect(branch()).toBe('main');
    places.branch = 'docs/overview';

    agents[0]?.emit(turnEnded());

    await vi.waitFor(() => {
      expect(branch()).toBe('docs/overview');
    });
    expect(statuses.length).toBeGreaterThan(0);
  });

  it.each([
    ['setting_up', 'Shop is still being set up.'],
    ['failed', 'Shop could not be set up. Its page says why.']
  ] as const)('is not made in an environment that is %s', (status, reason) => {
    const { environmentId, liveThread, places } = setUpEnvironment(status);

    expect(liveThread.send('hi', { environmentId })).toBe(reason);
    expect(places.copied).toHaveLength(0);
  });
});
