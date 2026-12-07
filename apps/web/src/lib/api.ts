import { type Chat, chatSchema } from '@agent-chat/shared';

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    throw new Error(`${init?.method ?? 'GET'} /api${path} answered ${String(response.status)}`);
  }
  return response;
}

export async function fetchChats(): Promise<Chat[]> {
  const response = await request('/chats');
  const body: unknown = await response.json();
  return chatSchema.array().parse(body);
}

export async function createChat(): Promise<Chat> {
  const response = await request('/chats', { method: 'POST' });
  const body: unknown = await response.json();
  return chatSchema.parse(body);
}

export async function deleteChat(chatId: string): Promise<void> {
  await request(`/chats/${chatId}`, { method: 'DELETE' });
}
