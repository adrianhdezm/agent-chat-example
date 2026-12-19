import { type Thread, type UnsavedWork, threadSchema, unsavedWorkSchema } from '@cortex/protocol';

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

/** What is lost with a thread. */
export function fetchUnsavedWork(threadId: string): Promise<UnsavedWork> {
  return httpClient.get(`/api/threads/${threadId}/unsaved-work`, unsavedWorkSchema);
}
