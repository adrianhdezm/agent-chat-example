import { once } from 'node:events';
import { type RequestListener, type Server, createServer } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import { closeServer } from '../../../../../src/platform/transport/http/close-server.ts';

/** Longer than any of these takes to close when nothing holds it up. */
const LONG_MS = 60_000;

describe('close-server', () => {
  let server: Server | undefined;

  const start = async (handler: RequestListener = (_req, res) => res.end('done')): Promise<number> => {
    server = createServer(handler).listen(0, '127.0.0.1');
    await once(server, 'listening');
    return (server.address() as AddressInfo).port;
  };
  const close = (graceMs: number) => (server ? closeServer(server, graceMs) : Promise.reject(new Error('Not started')));

  afterEach(() => {
    server?.closeAllConnections();
    server = undefined;
  });

  it('does not wait for a connection on which nothing was ever sent', async () => {
    const port = await start();
    const silent = connect(port, '127.0.0.1');
    await Promise.all([once(silent, 'connect'), server && once(server, 'connection')]);
    const ended = once(silent, 'close');

    await close(50);

    await expect(ended).resolves.toBeDefined();
  });

  it('lets a request under way finish', async () => {
    let finish: (() => void) | undefined;
    const port = await start((_req, res) => {
      finish = () => res.end('done');
    });
    const answer = fetch(`http://127.0.0.1:${String(port)}/`);
    await expect.poll(() => finish).toBeDefined();

    const closed = close(LONG_MS);
    finish?.();

    const response = await answer;
    expect(await response.text()).toBe('done');
    await closed;
  });

  it('closes at once when nothing is under way, also with a connection that is kept alive', async () => {
    const port = await start();
    const response = await fetch(`http://127.0.0.1:${String(port)}/`);
    await response.text();

    await expect(close(LONG_MS)).resolves.toBeUndefined();
  });
});
