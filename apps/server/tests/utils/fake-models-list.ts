import { once } from 'node:events';
import { type IncomingHttpHeaders, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Stands in for the address a key is tried at: it answers everything with one status, and keeps what it was asked. */
export async function startModelsList(status: number) {
  const asked: { path: string | undefined; headers: IncomingHttpHeaders }[] = [];
  const server = createServer((req, res) => {
    asked.push({ path: req.url, headers: req.headers });
    res.writeHead(status, status === 302 ? { location: '/elsewhere' } : {}).end('{}');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    asked,
    close: () => {
      server.close();
      server.closeAllConnections();
    }
  };
}
