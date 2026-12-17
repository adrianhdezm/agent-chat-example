import { vi } from 'vitest';

import type { Agent, Environment, HarnessId, Harnesses, Thread } from '@cortex/protocol';

/** A request the test answers when it wants to, so that it decides what is late. */
export interface PendingRequest {
  readonly request: string;
  readonly answer: (body?: unknown, status?: number) => void;
}

/** An agent someone made, unless it is named as its harness is. */
export function agentOf(digit: number, name: string, harness: HarnessId = 'claude'): Agent {
  return {
    id: `00000000-0000-4000-8000-0000000000a${String(digit)}`,
    name,
    harness,
    model: null,
    instructions: '',
    canWrite: true,
    isBuiltIn: name.toLowerCase() === harness,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

export const claude = agentOf(1, 'Claude');
export const codex = agentOf(2, 'Codex', 'codex');

export const bothHarnesses: Harnesses = {
  harnesses: [
    { id: 'claude', isAvailable: true },
    { id: 'codex', isAvailable: true }
  ],
  defaultHarness: 'claude'
};

export function environmentOf(digit: number, name: string): Environment {
  return {
    id: `00000000-0000-4000-8000-0000000000e${String(digit)}`,
    name,
    folder: name.toLowerCase(),
    description: '',
    variables: [],
    repositories: [],
    setupScript: '',
    allowedWebsites: [],
    setupStatus: 'ready',
    setupError: '',
    isBuiltIn: name === 'Default',
    isArchived: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

export const defaultEnvironment = environmentOf(1, 'Default');

export function threadOf(digit: number, title: string): Thread {
  const id = `00000000-0000-4000-8000-00000000000${String(digit)}`;
  return {
    id,
    title,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    agent: { id: claude.id, name: 'Claude', harness: 'claude' },
    environment: { id: defaultEnvironment.id, name: 'Default' },
    branch: null,
    workingCopyId: null,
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
      answer: (body, status = 200) => {
        resolve(body === undefined ? new Response(null, { status: 204 }) : Response.json(body, { status }));
      }
    });
    return promise;
  });
  return requests;
}
