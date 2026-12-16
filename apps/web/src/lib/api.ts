import { type Harnesses, type Thread, harnessesSchema, threadSchema } from '@agent-chat/protocol';

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    throw new Error(`${init?.method ?? 'GET'} /api${path} answered ${String(response.status)}`);
  }
  return response;
}

export async function fetchThreads(): Promise<Thread[]> {
  const response = await request('/threads');
  const body: unknown = await response.json();
  return threadSchema.array().parse(body);
}

export async function fetchHarnesses(): Promise<Harnesses> {
  const response = await request('/harnesses');
  const body: unknown = await response.json();
  return harnessesSchema.parse(body);
}

export async function createThread(): Promise<Thread> {
  const response = await request('/threads', { method: 'POST' });
  const body: unknown = await response.json();
  return threadSchema.parse(body);
}

export async function deleteThread(threadId: string): Promise<void> {
  await request(`/threads/${threadId}`, { method: 'DELETE' });
}
