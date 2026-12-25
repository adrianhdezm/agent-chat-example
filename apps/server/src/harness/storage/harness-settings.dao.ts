import { eq, ne } from 'drizzle-orm';

import type { HarnessId } from '@cortex/protocol';

import type { DbClient } from '../../platform/database/client.ts';
import { type HarnessSettingsModel, type SaveHarnessSettingsInput, harnessSettings } from './harness-settings.schema.ts';

/** What was picked for each harness, at most a row for each. */
export class HarnessSettingsDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ harness }: { readonly harness: HarnessId }): HarnessSettingsModel | null {
    return this.#db.select().from(harnessSettings).where(eq(harnessSettings.harness, harness)).get() ?? null;
  }

  /** The harness new threads are with, when one was picked. */
  getDefault(): HarnessSettingsModel | null {
    return this.#db.select().from(harnessSettings).where(eq(harnessSettings.isDefault, true)).get() ?? null;
  }

  /** Keeps what is given of a harness, and leaves the rest as it was. One that becomes the default takes the place of the other. */
  save(input: SaveHarnessSettingsInput): void {
    this.#db.transaction((tx) => {
      if (input.isDefault === true) {
        tx.update(harnessSettings).set({ isDefault: false }).where(ne(harnessSettings.harness, input.harness)).run();
      }
      tx.insert(harnessSettings).values(input).onConflictDoUpdate({ target: harnessSettings.harness, set: input }).run();
    });
  }
}
