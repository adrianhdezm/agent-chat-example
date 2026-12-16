export interface IdInput {
  readonly id: string;
}

/**
 * What a table's DAO does, after the Drizzle guide's contract, with two changes. Its paged `list` waits until a list is too long
 * to load at once. And it is synchronous: better-sqlite3 is, and a live thread relies on each write being done before it handles
 * what comes next.
 */
export interface Dao<T, CreateInput, UpdateInput extends IdInput> {
  get(input: IdInput): T | null;
  create(input: CreateInput): T;
  /** Throws `NotFoundError` when there is no such row. */
  update(input: UpdateInput): T;
  /** Throws `NotFoundError` when there is no such row. */
  delete(input: IdInput): void;
}
