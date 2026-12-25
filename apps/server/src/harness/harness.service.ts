import {
  HARNESS_NAME,
  type HarnessChanges,
  type HarnessId,
  type HarnessStatus,
  type Harnesses,
  MODELS,
  type ModelId,
  harnessIdSchema,
  isModelOf,
  needsSetup
} from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { PendingWork } from '../platform/lib/pending-work.ts';
import { logger } from '../platform/logger.ts';
import { type HarnessMachine, createHarnessMachine } from './actors/harness.actor.ts';
import { sessionFor } from './actors/harness.utils.ts';
import { type HarnessSet, type HarnessSettings, harnessesFrom } from './adapters/harness.factory.ts';
import { LOGIN_CHECK_TIMEOUT_MS, LOGIN_LOG, LOGIN_RETRY_MS, LOGIN_WATCH_MS } from './harness.constants.ts';
import type { Harness, OpenMcpAccess } from './harness.interface.ts';
import { HarnessSettingsDao } from './storage/harness-settings.dao.ts';

/**
 * The harnesses, how the login of each stands, what runs their sessions, and what was picked for them, which goes before what `.env`
 * says. Who else needs a harness names it by its id.
 *
 * A harness can be logged in and out while the server runs, so none is left out: the service watches whether each has a login, tries
 * the ones there are, and says when that changes what can run.
 */
export class HarnessService {
  readonly #harnesses: ReadonlyMap<HarnessId, Harness>;
  readonly #statuses = new Map<HarnessId, HarnessStatus>();
  /** The check of each harness that is under way. */
  readonly #checks = new Map<HarnessId, Promise<void>>();
  /** When the login of each was last tried. */
  readonly #checkedAt = new Map<HarnessId, number>();
  readonly #defaultModels: Readonly<Record<HarnessId, ModelId>>;
  readonly #defaultHarness: HarnessId | undefined;
  readonly #settingsDao: HarnessSettingsDao;
  readonly #closing = new PendingWork();
  readonly #stopping = new AbortController();
  readonly #changes = new Emitter();
  #watch: NodeJS.Timeout | undefined;
  /** The machine of one session, for a thread to start. */
  readonly machine: HarnessMachine;

  /** `openMcpAccess` is how a session reaches the MCP servers of its agent. */
  constructor(db: DbClient, { harnesses, defaultHarness, defaultModels }: HarnessSet, openMcpAccess: OpenMcpAccess) {
    this.#settingsDao = new HarnessSettingsDao(db);
    this.#harnesses = harnesses;
    for (const harness of harnesses.values()) {
      this.#statuses.set(harness.id, harness.hasCredentials() ? 'checking' : 'not_set_up');
    }
    this.#defaultModels = defaultModels;
    this.#defaultHarness = defaultHarness;
    const onFailure = (id: HarnessId): void => void this.#check(id);
    this.machine = createHarnessMachine({ session: sessionFor({ harnesses, closing: this.#closing, openMcpAccess, onFailure }) });
  }

  /** With every harness there is. */
  static fromSettings(db: DbClient, settings: HarnessSettings, openMcpAccess: OpenMcpAccess): HarnessService {
    return new HarnessService(db, harnessesFrom(settings), openMcpAccess);
  }

  /** Tries each login, and goes on looking for those that come, go or start to work, until `close`. */
  start(): void {
    void this.check();
    this.#watch = setInterval(() => {
      for (const id of this.#harnesses.keys()) {
        if (this.#isDue(id)) {
          void this.#check(id);
        }
      }
    }, LOGIN_WATCH_MS);
  }

  /** Stops looking, and ends the checks under way. `settled` waits for them. */
  close(): void {
    clearInterval(this.#watch);
    this.#stopping.abort();
  }

  /** Calls the listener when what `describe` says of a harness changes: how its login stands, or what is picked for it. */
  onHarnessesChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Tries every login again, and settles once each was. */
  async check(): Promise<void> {
    await Promise.all([...this.#harnesses.keys()].map((id) => this.#check(id)));
  }

  /**
   * The harness whose built-in agent a new thread is with: the one that was picked, or else the one `.env` names, for as long as it
   * can run, or else the first that can. With none that can, it is the one it would be if all could.
   */
  get defaultHarness(): HarnessId {
    const inOrder = [this.#settingsDao.getDefault()?.harness, this.#defaultHarness, ...harnessIdSchema.options].filter(
      (id) => id !== undefined
    );
    return inOrder.find((id) => this.has(id)) ?? inOrder[0] ?? 'claude';
  }

  /** Every harness as the clients get it, also one that is not logged in. */
  describe(): Harnesses {
    const harnesses = [...this.#harnesses.values()].map(({ id, home }) => ({
      id,
      status: this.#statusOf(id),
      defaultModel: this.defaultModel(id),
      home
    }));
    return { harnesses, defaultHarness: this.defaultHarness };
  }

  /** Picks a default. Throws `ConflictError` for a model of another harness, and for new threads on one that is not set up. */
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

  /** Whether the harness can run, as far as is known: it has a login, which was not refused. */
  has(id: HarnessId): boolean {
    return !needsSetup(this.#statusOf(id));
  }

  /**
   * The model of an agent on the harness that names none, also for a harness that is not set up: the one that was picked, for as
   * long as there is such a model.
   */
  defaultModel(id: HarnessId): ModelId {
    const picked = this.#settingsDao.get({ harness: id })?.defaultModel ?? null;
    return picked !== null && isModelOf(id, picked) ? picked : this.#defaultModels[id];
  }

  /** Settles once the process of each session that was closed so far has ended, and each check under way. */
  settled(): Promise<void> {
    return this.#closing.settled();
  }

  #statusOf(id: HarnessId): HarnessStatus {
    return this.#statuses.get(id) ?? 'not_set_up';
  }

  /** Whether a harness got a login or lost it since it was last tried, or has one that did not work then and may by now. */
  #isDue(id: HarnessId): boolean {
    const status = this.#statusOf(id);
    if (this.#harnesses.get(id)?.hasCredentials() !== (status !== 'not_set_up')) {
      return true;
    }
    const isRetried = status === 'unverified' || status === 'refused';
    return isRetried && Date.now() - (this.#checkedAt.get(id) ?? 0) >= LOGIN_RETRY_MS;
  }

  /** Tries the login of a harness, unless that is under way, and says when it stands otherwise by now. */
  #check(id: HarnessId): Promise<void> {
    const underWay = this.#checks.get(id);
    if (underWay) {
      return underWay;
    }
    if (this.#stopping.signal.aborted) {
      return Promise.resolve();
    }
    const check = this.#tryLogin(id).finally(() => {
      this.#checks.delete(id);
    });
    this.#checks.set(id, check);
    this.#closing.add(check);
    return check;
  }

  async #tryLogin(id: HarnessId): Promise<void> {
    const harness = this.#harnesses.get(id);
    if (!harness) {
      return;
    }
    const signal = AbortSignal.any([this.#stopping.signal, AbortSignal.timeout(LOGIN_CHECK_TIMEOUT_MS)]);
    let found: HarnessStatus = 'not_set_up';
    try {
      found = harness.hasCredentials() ? await harness.checkLogin(signal) : 'not_set_up';
    } catch (err) {
      logger.error({ err, harness: id }, 'login not checked');
      found = 'unverified';
    }
    // One that was logged out meanwhile has nothing left that could work.
    const status = harness.hasCredentials() ? found : 'not_set_up';
    this.#checkedAt.set(id, Date.now());
    if (this.#stopping.signal.aborted || status === this.#statusOf(id)) {
      return;
    }
    this.#statuses.set(id, status);
    logger.info(`${HARNESS_NAME[id]}: ${LOGIN_LOG[status]}`);
    this.#changes.emit();
  }
}
