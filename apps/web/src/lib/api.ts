import { type Task, taskSchema } from '@agent-chat/shared';

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    throw new Error(`${init?.method ?? 'GET'} /api${path} answered ${String(response.status)}`);
  }
  return response;
}

export async function fetchTasks(): Promise<Task[]> {
  const response = await request('/tasks');
  const body: unknown = await response.json();
  return taskSchema.array().parse(body);
}

export async function createTask(): Promise<Task> {
  const response = await request('/tasks', { method: 'POST' });
  const body: unknown = await response.json();
  return taskSchema.parse(body);
}

export async function deleteTask(taskId: string): Promise<void> {
  await request(`/tasks/${taskId}`, { method: 'DELETE' });
}
