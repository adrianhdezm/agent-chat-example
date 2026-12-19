import type { ServerNotification } from './generated/ServerNotification.ts';

/** The commands Codex runs, from the app server's notifications. One goes on after its turn until it ends, or is terminated. */
export class RunningCommands {
  readonly #commands = new Map<string, { readonly turnId: string; readonly processId: string }>();

  observe(notification: ServerNotification): void {
    if (notification.method === 'item/started') {
      const { item, turnId } = notification.params;
      if (item.type === 'commandExecution' && item.processId !== null) {
        this.#commands.set(item.id, { turnId, processId: item.processId });
      }
    } else if (notification.method === 'item/completed') {
      this.#commands.delete(notification.params.item.id);
    }
  }

  /** The processes of those that a turn started and that have not ended. */
  processesOf(turnId: string): string[] {
    return [...this.#commands.values()].filter((command) => command.turnId === turnId).map(({ processId }) => processId);
  }
}
