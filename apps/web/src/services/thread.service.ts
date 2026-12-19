import { type Thread, type UnsavedWork, threadSchema, unsavedWorkSchema } from '@cortex/protocol';

import { api } from '~/services/api-client';

export function fetchThreads(): Promise<Thread[]> {
  return api.get('/threads', threadSchema.array());
}

export function createThread(): Promise<Thread> {
  return api.post('/threads', threadSchema);
}

export function deleteThread(threadId: string): Promise<void> {
  return api.delete(`/threads/${threadId}`);
}

/** What is lost with a thread. */
export function fetchUnsavedWork(threadId: string): Promise<UnsavedWork> {
  return api.get(`/threads/${threadId}/unsaved-work`, unsavedWorkSchema);
}
