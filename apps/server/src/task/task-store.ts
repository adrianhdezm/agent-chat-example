import { randomUUID } from 'node:crypto';

import type { Task, TaskMessage, ToolUseMessage } from '@agent-chat/shared';

const DEFAULT_TITLE = 'New Task';
const TITLE_LENGTH = 50;

type WithoutIdentity<T> = T extends unknown ? Omit<T, 'id' | 'taskId' | 'timestamp'> : never;
/** A message before the store gives it an id, its task and a time. */
export type NewTaskMessage = WithoutIdentity<TaskMessage>;

interface Entry {
  task: Task;
  readonly messages: TaskMessage[];
}

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** The tasks and their messages, in memory: everything is lost when the server stops. */
export class TaskStore {
  readonly #entries = new Map<string, Entry>();

  createTask(title = DEFAULT_TITLE): Task {
    const now = new Date().toISOString();
    const task: Task = { id: randomUUID(), title, createdAt: now, updatedAt: now };
    this.#entries.set(task.id, { task, messages: [] });
    return task;
  }

  getTask(id: string): Task | undefined {
    return this.#entries.get(id)?.task;
  }

  /** Every task, the most recently active first. */
  listTasks(): Task[] {
    return [...this.#entries.values()].map(({ task }) => task).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Whether there was a task to delete. */
  deleteTask(id: string): boolean {
    return this.#entries.delete(id);
  }

  getMessages(taskId: string): readonly TaskMessage[] {
    return this.#entries.get(taskId)?.messages ?? [];
  }

  /** Adds a message and marks the task active; an untitled task takes its title from the first user message. */
  addMessage(taskId: string, message: NewTaskMessage): TaskMessage {
    const entry = this.#entries.get(taskId);
    if (!entry) {
      throw new Error(`Task ${taskId} not found`);
    }
    const added: TaskMessage = { ...message, id: randomUUID(), taskId, timestamp: new Date().toISOString() };
    entry.messages.push(added);
    const title = added.role === 'user' && entry.task.title === DEFAULT_TITLE ? titleFrom(added.content) : entry.task.title;
    entry.task = { ...entry.task, title, updatedAt: added.timestamp };
    return added;
  }

  /** Replaces what the agent said, as it goes on writing; undefined when the task has no such message. */
  setText(taskId: string, messageId: string, content: string): TaskMessage | undefined {
    return this.#replace(taskId, messageId, (message) => (message.role === 'assistant' ? { ...message, content } : undefined));
  }

  /** Records how a tool call ended; undefined when the task has no such call. */
  endToolUse(taskId: string, messageId: string, end: Pick<ToolUseMessage, 'status' | 'output'>): TaskMessage | undefined {
    return this.#replace(taskId, messageId, (message) => (message.role === 'tool_use' ? { ...message, ...end } : undefined));
  }

  #replace(taskId: string, messageId: string, change: (message: TaskMessage) => TaskMessage | undefined): TaskMessage | undefined {
    const messages = this.#entries.get(taskId)?.messages ?? [];
    // From the end, where the message being written is.
    const index = messages.findLastIndex(({ id }) => id === messageId);
    const message = messages[index];
    const changed = message && change(message);
    if (changed) {
      messages[index] = changed;
    }
    return changed;
  }
}
