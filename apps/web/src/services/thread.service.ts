import { type Thread, threadSchema } from '@cortex/protocol';

import { httpClient } from '~/lib/http-client';

export function fetchThreads(): Promise<Thread[]> {
  return httpClient.get('/api/threads', threadSchema.array());
}

export function createThread(): Promise<Thread> {
  return httpClient.post('/api/threads', threadSchema);
}

export function deleteThread(threadId: string): Promise<void> {
  return httpClient.delete(`/api/threads/${threadId}`);
}
