import http, { type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import https from 'node:https';
import { type Readable, pipeline } from 'node:stream';

/** What is asked of an address, and how long it may take to be reached. */
export interface OutgoingRequest {
  readonly method: string;
  readonly headers: OutgoingHttpHeaders;
  readonly body: Readable;
  /** Ends the request, also while its answer is still coming: the answer's body then fails. */
  readonly signal: AbortSignal;
  readonly connectTimeoutMs: number;
}

/**
 * Sends a request and settles with its answer as that begins, whatever its status: a redirect is an answer like any other, and is not
 * followed. Only being reached has a time limit, as an answer can take minutes, or never end. Each has a connection of its own: one
 * that is used again can have been closed at the other end, which would fail a request that must not be sent twice.
 */
export function sendRequest(url: string, { method, headers, body, signal, connectTimeoutMs }: OutgoingRequest): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const isSecure = url.startsWith('https:');
    const request = (isSecure ? https : http).request(url, { method, headers, signal, agent: false });
    const timer = setTimeout(() => {
      request.destroy(new Error('Not reached in time'));
    }, connectTimeoutMs);
    request.once('socket', (socket) => {
      socket.once(isSecure ? 'secureConnect' : 'connect', () => {
        clearTimeout(timer);
      });
    });
    request.once('close', () => {
      clearTimeout(timer);
    });
    request.once('response', resolve);
    // It stays: ending the request once the answer has begun is an error here too, and the answer's to tell.
    request.on('error', reject);
    pipeline(body, request, () => {
      // What went wrong is the request's own error, or that whoever sent the body has gone, which the signal says.
    });
  });
}
