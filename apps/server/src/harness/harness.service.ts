import {
  HARNESS_NAME,
  type HarnessChanges,
  type HarnessId,
  type Harnesses,
  MODELS,
  type ModelId,
  harnessIdSchema,
  isModelOf
} from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { PendingWork } from '../platform/lib/pending-work.ts';
import { type HarnessMachine, createHarnessMachine } from './actors/harness.actor.ts';
import { sessionFor } from './actors/harness.utils.ts';
import { type AvailableHarnesses, type HarnessSettings, harnessesFrom } from './adapters/harness.factory.ts';
import type { OpenMcpAccess } from './harness.interface.ts';
import { HarnessSettingsDao } from './storage/harness-settings.dao.ts';

/**
 * The harnesses this server can run, what runs their sessions, and what was picked for them, which goes before what `.env` says. Who else needs a harness names it by its id.
 */
export class HarnessService {
  readonly #available: ReadonlySet<HarnessId>;
  readonly #defaultModels: Readonly<Record<HarnessId, ModelId>>;
  readonly #defaultHarness: HarnessId;
  readonly #settingsDao: HarnessSettingsDao;
  readonly #closing = new PendingWork();
  readonly #changes = new Emitter();
  /** The machine of one session, for a thread to start. */
  readonly machine: HarnessMachine;

  /** `openMcpAccess` is how a session reaches the MCP servers of its agent. */
  constructor(db: DbClient, { harnesses, defaultHarness, defaultModels }: AvailableHarnesses, openMcpAccess: OpenMcpAccess) {
    this.#settingsDao = new HarnessSettingsDao(db);
    this.#available = new Set(harnesses.keys());
    this.#defaultModels = defaultModels;
    this.#defaultHarness = defaultHarness;
    this.machine = createHarnessMachine({ session: sessionFor(harnesses, this.#closing, openMcpAccess) });
  }

  /** With the harnesses that have credentials. Throws when none has, or the default one has not. */
  static fromSettings(db: DbClient, settings: HarnessSettings, openMcpAccess: OpenMcpAccess): HarnessService {
    return new HarnessService(db, harnessesFrom(settings), openMcpAccess);
  }

  /** Calls the listener when another model or another harness is picked as the default. */
  onHarnessesChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** The harness whose built-in agent a new thread is with: the one that was picked, for as long as this server can run it. */
  get defaultHarness(): HarnessId {
    const picked = this.#settingsDao.getDefault()?.harness;
    return picked !== undefined && this.has(picked) ? picked : this.#defaultHarness;
  }

  /** Every harness as the clients get it, also one this server cannot run. */
  describe(): Harnesses {
    const harnesses = harnessIdSchema.options.map((id) => ({ id, isAvailable: this.has(id), defaultModel: this.defaultModel(id) }));
    return { harnesses, defaultHarness: this.defaultHarness };
  }

  /** Picks a default. Throws `ConflictError` for a model of another harness, and for new threads on one this server cannot run. */
  change(id: HarnessId, { defaultModel, isDefault }: HarnessChanges): Harnesses {
    // Not `isModelOf`: with every harness it could be, the guard leaves no model to name in the refusal.
    const models: readonly string[] = MODELS[id];
    if (defaultModel !== undefined && !models.includes(defaultModel)) {
      throw new ConflictError(`${defaultModel} is not a model of ${HARNESS_NAME[id]}. Pick one of its own.`);
    }
    if (isDefault === true && !this.has(id)) {
      throw new ConflictError(`${HARNESS_NAME[id]} is not set up on this server.`);
    }
    this.#settingsDao.save({ harness: id, defaultModel, isDefault });
    this.#changes.emit();
    return this.describe();
  }

  /** The harnesses this server can run. */
  list(): HarnessId[] {
    return [...this.#available];
  }

  /** Whether this server can run the harness. */
  has(id: HarnessId): boolean {
    return this.#available.has(id);
  }

  /**
   * The model of an agent on the harness that names none, also for a harness this server cannot run: the one that was picked, for as
   * long as there is such a model.
   */
  defaultModel(id: HarnessId): ModelId {
    const picked = this.#settingsDao.get({ harness: id })?.defaultModel ?? null;
    return picked !== null && isModelOf(id, picked) ? picked : this.#defaultModels[id];
  }

  /** Settles once the process of each session that was closed so far has ended. */
  settled(): Promise<void> {
    return this.#closing.settled();
  }
}
