import type { NewProject, Project } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { ProjectDao } from './storage/project.dao.ts';
import { toProject } from './storage/project.mapper.ts';
import type { ProjectModel } from './storage/project.schema.ts';
import { RepositoryDao } from './storage/repository.dao.ts';

/** What the server connects the projects to. */
export interface ProjectHooks {
  /** Called with the project's id before it is deleted, while it is still there. If it throws, the project stays. */
  readonly beforeDelete: (projectId: string) => void;
}

/** The projects there are: the only way to read or change one. It tells who shows them of each change, and knows nothing of threads. */
export class ProjectService {
  readonly #projectDao: ProjectDao;
  readonly #repositoryDao: RepositoryDao;
  readonly #beforeDelete: ProjectHooks['beforeDelete'];
  readonly #changes = new Emitter();

  constructor(db: DbClient, { beforeDelete }: ProjectHooks) {
    this.#projectDao = new ProjectDao(db);
    this.#repositoryDao = new RepositoryDao(db);
    this.#beforeDelete = beforeDelete;
  }

  /** Calls the listener when a project is created, renamed or deleted. */
  onProjectsChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Every project, by name, each with its repositories. */
  list(): Project[] {
    const byProject = Map.groupBy(this.#repositoryDao.listAll(), ({ projectId }) => projectId);
    return this.#projectDao.listAll().map((project) => toProject(project, byProject.get(project.id) ?? []));
  }

  /** The project with that id, or `null` when there is none. */
  find(id: string): Project | null {
    const project = this.#projectDao.get({ id });
    return project && this.#describe(project);
  }

  /** Throws `ConflictError` when another project has its name. */
  create({ name }: NewProject): Project {
    this.#requireFreeName(name);
    const created = this.#projectDao.create({ name });
    this.#changes.emit();
    return this.#describe(created);
  }

  /** Throws `NotFoundError` when there is no such project, and `ConflictError` for a name another has. */
  rename(id: string, name: string): Project {
    this.#require(id);
    this.#requireFreeName(name, id);
    const renamed = this.#projectDao.update({ id, name });
    this.#changes.emit();
    return this.#describe(renamed);
  }

  /** Deletes the project, and what `beforeDelete` takes with it. Throws `NotFoundError` when there is no such project. */
  delete(id: string): void {
    this.#require(id);
    this.#beforeDelete(id);
    this.#projectDao.delete({ id });
    this.#changes.emit();
  }

  #describe(project: ProjectModel): Project {
    return toProject(project, this.#repositoryDao.listByProject({ projectId: project.id }));
  }

  #require(id: string): void {
    if (!this.#projectDao.get({ id })) {
      throw new NotFoundError('Project', id);
    }
  }

  #requireFreeName(name: string, ownId?: string): void {
    const holder = this.#projectDao.getByName({ name });
    if (holder && holder.id !== ownId) {
      throw new ConflictError(`There is already a project named ${holder.name}`);
    }
  }
}
