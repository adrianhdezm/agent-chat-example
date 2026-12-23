import { describe, expect, it } from 'vitest';

import { type SkillListState, emptySkillList, skillListReducer } from '~/state/skill-list/skill-list.reducer';

import { skillOf } from '../utils/stub-api';

const notes = skillOf(1, 'release-notes');
const review = skillOf(2, 'code-review');
const ready = skillListReducer(emptySkillList, { type: 'loaded', skills: [notes, review] });

const names = ({ skills }: SkillListState) => skills.map(({ name }) => name);

describe('skill-list', () => {
  it('lists the skills by name, whether they were loaded or saved', () => {
    const added = skillListReducer(ready, { type: 'saved', skill: skillOf(3, 'docs') });

    expect(names(ready)).toEqual(['code-review', 'release-notes']);
    expect(names(added)).toEqual(['code-review', 'docs', 'release-notes']);
  });

  it('puts a saved skill in place of what it was', () => {
    const changed = skillListReducer(ready, { type: 'saved', skill: { ...notes, name: 'changelog', version: 2 } });

    expect(changed.skills.map(({ name, version }) => [name, version])).toEqual([
      ['changelog', 2],
      ['code-review', 1]
    ]);
  });

  it('keeps the skills when they cannot be loaded again, and says why when they never were', () => {
    expect(skillListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
    expect(skillListReducer(emptySkillList, { type: 'failed', error: 'No' })).toMatchObject({ status: 'failed', error: 'No' });
  });

  it('drops a deleted skill', () => {
    expect(names(skillListReducer(ready, { type: 'deleted', skillId: notes.id }))).toEqual(['code-review']);
  });
});
