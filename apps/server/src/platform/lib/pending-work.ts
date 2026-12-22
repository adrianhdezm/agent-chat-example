/** Work that was started and is not done, such as an agent's process that is ending, for whoever must wait for all of it. */
export class PendingWork {
  readonly #pending = new Set<Promise<unknown>>();

  add(work: Promise<unknown>): void {
    const tracked = work.finally(() => {
      this.#pending.delete(tracked);
    });
    this.#pending.add(tracked);
  }

  /** Settles once all the work added so far has, whether it succeeded or not. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.#pending]);
  }
}
