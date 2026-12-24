import { describe, expect, it } from 'vitest';

import { type ProjectListState, emptyProjectList, projectListReducer } from '~/state/project-list/project-list.reducer';

import { projectOf } from '../utils/stub-api';

const webshop = projectOf(1, 'Webshop');
const finance = projectOf(2, 'Finance');
const ready = projectListReducer(emptyProjectList, { type: 'loaded', projects: [webshop, finance] });

const names = ({ projects }: ProjectListState) => projects.map(({ name }) => name);

describe('project-list', () => {
  it('lists the projects by name, whether they were loaded, saved or renamed', () => {
    const added = projectListReducer(ready, { type: 'saved', project: projectOf(3, 'Garden') });
    const renamed = projectListReducer(added, { type: 'saved', project: { ...webshop, name: 'Client shop' } });

    expect(names(ready)).toEqual(['Finance', 'Webshop']);
    expect(names(added)).toEqual(['Finance', 'Garden', 'Webshop']);
    expect(names(renamed)).toEqual(['Client shop', 'Finance', 'Garden']);
  });

  it('keeps the projects when they cannot be loaded again, and says why when they never were', () => {
    expect(projectListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
    expect(projectListReducer(emptyProjectList, { type: 'failed', error: 'No' })).toMatchObject({ status: 'failed', error: 'No' });
  });

  it('drops a deleted project', () => {
    expect(names(projectListReducer(ready, { type: 'deleted', projectId: webshop.id }))).toEqual(['Finance']);
  });

  it('keeps a project folded when the projects are loaded again, until it is unfolded', () => {
    const folded = projectListReducer(ready, { type: 'folded', projectId: webshop.id, isFolded: true });
    const reloaded = projectListReducer(folded, { type: 'loaded', projects: [webshop, finance] });
    const unfolded = projectListReducer(reloaded, { type: 'folded', projectId: webshop.id, isFolded: false });

    expect(reloaded.foldedIds).toEqual([webshop.id]);
    expect(unfolded.foldedIds).toEqual([]);
  });
});
