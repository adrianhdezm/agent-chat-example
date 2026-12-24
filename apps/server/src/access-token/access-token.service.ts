import type { AccessToken, AccessTokenChanges, NewAccessToken } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import type { SecretBox } from '../platform/lib/secret-box.ts';
import { AccessTokenDao } from './storage/access-token.dao.ts';
import { toAccessToken } from './storage/access-token.mapper.ts';
import type { AccessTokenModel } from './storage/access-token.schema.ts';

/** What the tokens are kept with, and what the server connects them to. */
export interface AccessTokenServiceOptions {
  /** What encrypts them; `null` when there is no key, and then none is saved or read. */
  readonly secretBox: SecretBox | null;
  /** Called with the token's id before it is deleted, while it is still there. If it throws, the token stays. */
  readonly beforeDelete: (tokenId: string) => void;
}

/**
 * The tokens there are: the only way to read or change one. A value comes in and is encrypted before it is saved, and goes out through
 * `valueOf` alone. It tells who shows the tokens of each change, and knows nothing of what includes one.
 */
export class AccessTokenService {
  readonly #accessTokenDao: AccessTokenDao;
  readonly #secretBox: SecretBox | null;
  readonly #beforeDelete: AccessTokenServiceOptions['beforeDelete'];
  readonly #changes = new Emitter();

  constructor(db: DbClient, { secretBox, beforeDelete }: AccessTokenServiceOptions) {
    this.#accessTokenDao = new AccessTokenDao(db);
    this.#secretBox = secretBox;
    this.#beforeDelete = beforeDelete;
  }

  /** Calls the listener when a token is created, changed or deleted. */
  onAccessTokensChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Every token, by name. */
  list(): AccessToken[] {
    return this.#accessTokenDao.listAll().map((token) => this.#told(token));
  }

  /** The token with that id, or `null` when there is none. */
  find(id: string): AccessToken | null {
    const token = this.#accessTokenDao.get({ id });
    return token && this.#told(token);
  }

  /** The secret itself, for what is about to send it where it is for, and for nothing else; `null` for one that is gone or cannot be read. */
  valueOf(id: string): string | null {
    const token = this.#accessTokenDao.get({ id });
    return token && this.#open(token);
  }

  /** Throws `ConflictError` when another token has its name, or when it cannot be encrypted. */
  create({ name, value }: NewAccessToken): AccessToken {
    this.#requireFreeName(name);
    const id = crypto.randomUUID();
    const created = this.#accessTokenDao.create({ id, name, sealedValue: this.#seal(value, id) });
    this.#changes.emit();
    return this.#told(created);
  }

  /** Throws `NotFoundError` when there is no such token, and `ConflictError` for a name another has or a value that cannot be encrypted. */
  update(id: string, { name, value }: AccessTokenChanges): AccessToken {
    const saved = this.#require(id);
    const isRenamed = name !== undefined && name !== saved.name;
    if (!isRenamed && value === undefined) {
      return this.#told(saved);
    }
    // Everything that can refuse comes before anything is changed.
    if (isRenamed) {
      this.#requireFreeName(name);
    }
    const sealedValue = value === undefined ? saved.sealedValue : this.#seal(value, id);
    const changed = this.#accessTokenDao.update({ id, name: name ?? saved.name, sealedValue });
    this.#changes.emit();
    return this.#told(changed);
  }

  /** Throws `NotFoundError` when there is no such token. */
  delete(id: string): void {
    this.#require(id);
    this.#beforeDelete(id);
    this.#accessTokenDao.delete({ id });
    this.#changes.emit();
  }

  /** The token as its clients are told of it. */
  #told(token: AccessTokenModel): AccessToken {
    return toAccessToken(token, this.#open(token) !== null);
  }

  #open({ id, sealedValue }: AccessTokenModel): string | null {
    return this.#secretBox?.open(sealedValue, this.#placeOf(id)) ?? null;
  }

  #seal(value: string, id: string): string {
    if (!this.#secretBox) {
      throw new ConflictError('The token cannot be encrypted, so it was not saved. The log of Cortex says what is wrong with its key');
    }
    return this.#secretBox.seal(value, this.#placeOf(id));
  }

  /** What a value is encrypted for: one that is put with another token in the database does not open. */
  #placeOf(id: string): string {
    return `access-token:${id}`;
  }

  #require(id: string): AccessTokenModel {
    const token = this.#accessTokenDao.get({ id });
    if (!token) {
      throw new NotFoundError('Token', id);
    }
    return token;
  }

  #requireFreeName(name: string): void {
    const holder = this.#accessTokenDao.getByName({ name });
    if (holder) {
      throw new ConflictError(`There is already a token named ${holder.name}`);
    }
  }
}
