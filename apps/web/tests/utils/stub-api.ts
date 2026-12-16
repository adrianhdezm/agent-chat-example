import { vi } from 'vitest';

import type { Thread } from '@agent-chat/protocol';

/** A request the test answers when it wants to, so that it decides what is late. */
export interface PendingRequest {
  readonly request: string;
  readonly answer: (body?: unknown) => void;
}

export function threadOf(digit: number, title: string): Thread {
  const id = `00000000-0000-4000-8000-00000000000${String(digit)}`;
  return {
    id,
    title,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    harness: 'claude',
    status: 'waiting'
  };
}

/** Keeps the requests to the API from a server, in the order they were made. */
export function stubApi(): PendingRequest[] {
  const requests: PendingRequest[] = [];
  vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
    const { promise, resolve } = Promise.withResolvers<Response>();
    requests.push({
      request: `${init?.method ?? 'GET'} ${input instanceof Request ? input.url : input.toString()}`,
      answer: (body) => {
        resolve(body === undefined ? new Response(null, { status: 204 }) : Response.json(body));
      }
    });
    return promise;
  });
  return requests;
}
