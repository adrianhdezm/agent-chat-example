import { asc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { type CreateProjectInput, type ProjectModel, type UpdateProjectInput, project } from './project.schema.ts';

export class ProjectDao implements Dao<ProjectModel, CreateProjectInput, UpdateProjectInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): ProjectModel | null {
    return this.#db.select().from(project).where(eq(project.id, id)).get() ?? null;
  }

  /** The project with that name, in any case: no two share one. */
  getByName({ name }: { readonly name: string }): ProjectModel | null {
    return (
      this.#db
        .select()
        .from(project)
        .where(sql`lower(${project.name}) = lower(${name})`)
        .get() ?? null
    );
  }

  /** Every project, by name. */
  listAll(): ProjectModel[] {
    return this.#db
      .select()
      .from(project)
      .orderBy(asc(sql`lower(${project.name})`))
      .all();
  }

  create(input: CreateProjectInput): ProjectModel {
    return this.#db.insert(project).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateProjectInput): ProjectModel {
    const [row] = this.#db
      .update(project)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(project.id, id))
      .returning()
      .all();
    if (!row) {
      throw new NotFoundError('Project', id);
    }
    return row;
  }

  /** Deletes the project. What must happen first is `ProjectService`'s to see to. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(project).where(eq(project.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Project', id);
    }
  }
}
