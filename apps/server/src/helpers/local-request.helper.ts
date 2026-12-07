import type { IncomingHttpHeaders } from 'node:http';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLocalUrl(url: string): boolean {
  return URL.canParse(url) && LOCAL_HOSTNAMES.has(new URL(url).hostname);
}

/**
 * Whether a request comes from this machine's own pages. Listening on localhost is not enough when the agent has Bash:
 * any website open in the browser can reach localhost, and WebSockets ignore the same-origin policy. `Origin` stops those
 * pages, and `Host` stops a site that points its own domain at 127.0.0.1.
 */
export function isLocalRequest({ host, origin }: IncomingHttpHeaders): boolean {
  return host !== undefined && isLocalUrl(`http://${host}`) && (origin === undefined || isLocalUrl(origin));
}
