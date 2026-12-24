import type { HarnessId, ModelId } from '@cortex/protocol';

import { PendingWork } from '../platform/lib/pending-work.ts';
import { type HarnessMachine, createHarnessMachine } from './actors/harness.actor.ts';
import { sessionFor } from './actors/harness.utils.ts';
import { type AvailableHarnesses, type HarnessSettings, harnessesFrom } from './adapters/harness.factory.ts';
import type { OpenMcpAccess } from './harness.interface.ts';

/** The harnesses this server can run, and what runs their sessions. Who else needs a harness names it by its id. */
export class HarnessService {
  readonly #available: ReadonlySet<HarnessId>;
  readonly #defaultModels: Readonly<Record<HarnessId, ModelId>>;
  readonly #closing = new PendingWork();
  /** The one whose built-in agent a new thread is with. */
  readonly defaultHarness: HarnessId;
  /** The machine of one session, for a thread to start. */
  readonly machine: HarnessMachine;

  /** `openMcpAccess` is how a session reaches the MCP servers of its agent. */
  constructor({ harnesses, defaultHarness, defaultModels }: AvailableHarnesses, openMcpAccess: OpenMcpAccess) {
    this.#available = new Set(harnesses.keys());
    this.#defaultModels = defaultModels;
    this.defaultHarness = defaultHarness;
    this.machine = createHarnessMachine({ session: sessionFor(harnesses, this.#closing, openMcpAccess) });
  }

  /** With the harnesses that have credentials. Throws when none has, or the default one has not. */
  static fromSettings(settings: HarnessSettings, openMcpAccess: OpenMcpAccess): HarnessService {
    return new HarnessService(harnessesFrom(settings), openMcpAccess);
  }

  /** The harnesses this server can run. */
  list(): HarnessId[] {
    return [...this.#available];
  }

  /** Whether this server can run the harness. */
  has(id: HarnessId): boolean {
    return this.#available.has(id);
  }

  /** The model of an agent on the harness that names none, also for a harness this server cannot run. */
  defaultModel(id: HarnessId): ModelId {
    return this.#defaultModels[id];
  }

  /** Settles once the process of each session that was closed so far has ended. */
  settled(): Promise<void> {
    return this.#closing.settled();
  }
}
