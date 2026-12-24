import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { NotFoundError } from '../../../src/platform/errors/not-found.error.ts';
import { ProjectService } from '../../../src/project/project.service.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('project.service', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  const projectsWith = (beforeDelete: (projectId: string) => void = () => undefined) => new ProjectService(daos.db, { beforeDelete });

  it('calls beforeDelete while the project is still there, then deletes it', () => {
    const found: (string | undefined)[] = [];
    const projects: ProjectService = projectsWith((id) => found.push(projects.find(id)?.name));
    const { id } = projects.create({ name: 'Webshop' });

    projects.delete(id);

    expect(found).toEqual(['Webshop']);
    expect(projects.find(id)).toBeNull();
  });

  it('keeps the project, and says nothing changed, when beforeDelete throws', () => {
    // Arrange
    const projects = projectsWith(() => {
      throw new Error('not emptied');
    });
    const { id } = projects.create({ name: 'Webshop' });
    const onChange = vi.fn();
    projects.onProjectsChange(onChange);

    // Act and assert
    expect(() => {
      projects.delete(id);
    }).toThrow('not emptied');
    expect(projects.find(id)?.name).toBe('Webshop');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('refuses a name another project has, in any case, and lets a project change the case of its own', () => {
    const projects = projectsWith();
    const { id } = projects.create({ name: 'Webshop' });
    const { id: other } = projects.create({ name: 'Finance' });

    expect(() => projects.create({ name: 'webshop' })).toThrow(ConflictError);
    expect(() => projects.rename(other, 'WEBSHOP')).toThrow('There is already a project named Webshop');
    expect(projects.rename(id, 'WebShop').name).toBe('WebShop');
    expect(projects.list().map(({ name }) => name)).toEqual(['Finance', 'WebShop']);
  });

  it('refuses to rename or delete a project there is not, and deletes nothing with it', () => {
    const beforeDelete = vi.fn();
    const projects = projectsWith(beforeDelete);

    expect(() => projects.rename(UNKNOWN_ID, 'Webshop')).toThrow(NotFoundError);
    expect(() => {
      projects.delete(UNKNOWN_ID);
    }).toThrow(NotFoundError);
    expect(beforeDelete).not.toHaveBeenCalled();
  });
});
