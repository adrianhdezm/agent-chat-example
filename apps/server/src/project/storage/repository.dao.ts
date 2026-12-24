import { and, asc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { type CreateRepositoryInput, type RepositoryModel, type UpdateRepositoryInput, repository } from './repository.schema.ts';

export class RepositoryDao implements Dao<RepositoryModel, CreateRepositoryInput, UpdateRepositoryInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): RepositoryModel | null {
    return this.#db.select().from(repository).where(eq(repository.id, id)).get() ?? null;
  }

  /** The repository of a project with that name, in any case: no two share one. */
  getByName({ projectId, name }: Pick<RepositoryModel, 'projectId' | 'name'>): RepositoryModel | null {
    return (
      this.#db
        .select()
        .from(repository)
        .where(and(eq(repository.projectId, projectId), sql`lower(${repository.name}) = lower(${name})`))
        .get() ?? null
    );
  }

  /** The repositories of every project, by name. */
  listAll(): RepositoryModel[] {
    return this.#db
      .select()
      .from(repository)
      .orderBy(asc(sql`lower(${repository.name})`))
      .all();
  }

  listByProject({ projectId }: Pick<RepositoryModel, 'projectId'>): RepositoryModel[] {
    return this.listAll().filter((saved) => saved.projectId === projectId);
  }

  create(input: CreateRepositoryInput): RepositoryModel {
    return this.#db.insert(repository).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateRepositoryInput): RepositoryModel {
    const [row] = this.#db.update(repository).set(changes).where(eq(repository.id, id)).returning().all();
    if (!row) {
      throw new NotFoundError('Repository', id);
    }
    return row;
  }

  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(repository).where(eq(repository.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Repository', id);
    }
  }
}
