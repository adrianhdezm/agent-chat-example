import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';
import { logger } from '../logger.ts';
import { SetupError } from '../models/setup-error.model.ts';
import type { WorkingCopyRegistry } from './working-copy-registry.ts';

type Outcome =
  | { readonly type: 'ready'; readonly workingCopyId: string }
  | { readonly type: 'stopped' }
  /** With why, for who wrote the message. */
  | { readonly type: 'failed'; readonly reason: string };

/** The making of a thread's working copy, which can be stopped. */
export class ThreadPreparation {
  readonly #workingCopyRegistry: WorkingCopyRegistry;
  readonly #stopper = new AbortController();

  constructor(workingCopyRegistry: WorkingCopyRegistry) {
    this.#workingCopyRegistry = workingCopyRegistry;
  }

  /** Makes it, on a branch that exists or on the main one. One that is stopped leaves nothing, also when it was just done. */
  async run(environment: EnvironmentRow, branch: string | null): Promise<Outcome> {
    const { signal } = this.#stopper;
    try {
      const workingCopyId = await this.#workingCopyRegistry.make(environment, { branch, signal });
      return { type: 'ready', workingCopyId };
    } catch (err) {
      if (signal.aborted) {
        return { type: 'stopped' };
      }
      if (err instanceof SetupError) {
        return { type: 'failed', reason: err.message };
      }
      logger.error({ err, environmentId: environment.id }, 'working copy not made');
      return { type: 'failed', reason: 'The files could not be prepared.' };
    }
  }

  stop(): void {
    this.#stopper.abort();
  }
}
