import type { StartAgent } from '../models/agent.model.ts';
import { TaskSession } from './task-session.ts';
import type { TaskStore } from './task-store.ts';

/** The live session of each task, created the first time someone opens it. */
export class TaskSessions {
  readonly #sessions = new Map<string, TaskSession>();
  readonly #store: TaskStore;
  readonly #startAgent: StartAgent;

  constructor(store: TaskStore, startAgent: StartAgent) {
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** The task's session, or undefined when there is no such task. */
  open(taskId: string): TaskSession | undefined {
    const existing = this.#sessions.get(taskId);
    if (existing || !this.#store.getTask(taskId)) {
      return existing;
    }
    const session = new TaskSession(taskId, this.#store, this.#startAgent);
    this.#sessions.set(taskId, session);
    return session;
  }

  close(taskId: string): void {
    this.#sessions.get(taskId)?.close();
    this.#sessions.delete(taskId);
  }

  closeAll(): void {
    for (const taskId of [...this.#sessions.keys()]) {
      this.close(taskId);
    }
  }
}
