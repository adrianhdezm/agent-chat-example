import { type Conversation, conversationSchema } from '@agent-chat/shared';

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    throw new Error(`${init?.method ?? 'GET'} /api${path} answered ${String(response.status)}`);
  }
  return response;
}

export async function fetchConversations(): Promise<Conversation[]> {
  const response = await request('/conversations');
  const body: unknown = await response.json();
  return conversationSchema.array().parse(body);
}

export async function createConversation(): Promise<Conversation> {
  const response = await request('/conversations', { method: 'POST' });
  const body: unknown = await response.json();
  return conversationSchema.parse(body);
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await request(`/conversations/${conversationId}`, { method: 'DELETE' });
}
