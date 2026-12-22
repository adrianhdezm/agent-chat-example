import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

/** What Claude left running in the background, from the SDK's messages. It goes on after its turn until it ends, or is stopped. */
export class BackgroundTasks {
  #running: readonly string[] = [];
  #fromEarlierTurns: ReadonlySet<string> = new Set();

  observe(message: SDKMessage): void {
    if (message.type !== 'system') {
      return;
    }
    if (message.subtype === 'init') {
      // The SDK sends it at the start of every turn.
      this.#fromEarlierTurns = new Set(this.#running);
    } else if (message.subtype === 'background_tasks_changed') {
      // All that run now, each time.
      this.#running = message.tasks.map(({ task_id: id }) => id);
    }
  }

  /** The ids of those that the latest turn started and that still run. */
  ofTurn(): string[] {
    return this.#running.filter((id) => !this.#fromEarlierTurns.has(id));
  }
}
