/** The listeners to one kind of change, each called in turn when it happens. */
export class Emitter {
  readonly #listeners = new Set<() => void>();

  on(listener: () => void): void {
    this.#listeners.add(listener);
  }

  emit(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
