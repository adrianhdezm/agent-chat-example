import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_SKILL_LENGTH } from '@cortex/protocol';

import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { SkillService } from '../../../src/skill/skill.service.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const notes = {
  name: 'release-notes',
  description: 'Writes release notes.',
  instructions: 'Group them by what changed.',
  files: [],
  invocableBy: 'anyone' as const
};

describe('skill.service', () => {
  let daos: TestDb;
  let skills: SkillService;
  beforeEach(() => {
    daos = createTestDb();
    skills = new SkillService(daos.db, { beforeDelete: () => undefined });
  });
  afterEach(() => {
    daos.close();
  });

  it('adds a version when what the skill says changes, and keeps what it said before', () => {
    const { id } = skills.create(notes);

    const changed = skills.update(id, { instructions: 'Keep them short.' });

    expect(changed).toMatchObject({ version: 2, description: notes.description, instructions: 'Keep them short.' });
    expect(skills.versions(id).map(({ version, instructions }) => [version, instructions])).toEqual([
      [2, 'Keep them short.'],
      [1, notes.instructions]
    ]);
  });

  it.each([
    ['says the same as before', { description: notes.description, instructions: notes.instructions, files: [] }],
    ['only has another name', { name: 'changelog' }]
  ])('adds no version when a change %s', (_case, changes) => {
    const { id } = skills.create(notes);

    const changed = skills.update(id, changes);

    expect(changed.version).toBe(1);
    expect(skills.versions(id)).toHaveLength(1);
  });

  it('says the skills changed when one is created, changed or deleted, and not when a change changes nothing', () => {
    const onChange = vi.fn();
    skills.onSkillsChange(onChange);

    const { id } = skills.create(notes);
    skills.update(id, { name: 'changelog' });
    skills.update(id, { name: 'changelog', instructions: notes.instructions });
    skills.delete(id);

    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('changes nothing of a skill when its new name is taken, or what it would say is too long', () => {
    // Arrange
    skills.create({ ...notes, name: 'changelog' });
    const { id } = skills.create({ ...notes, files: [{ path: 'notes.md', content: 'x'.repeat(MAX_SKILL_LENGTH - 100) }] });

    // Act and assert
    expect(() => skills.update(id, { name: 'changelog', instructions: 'Keep them short.' })).toThrow(ConflictError);
    expect(() => skills.update(id, { name: 'summary', instructions: 'x'.repeat(101) })).toThrow(/60,000 characters/);
    expect(skills.find(id)).toMatchObject({ name: 'release-notes', version: 1, instructions: notes.instructions });
  });

  it('changes whether a message can call a skill without a new version, and says the skills changed only when it does', () => {
    const { id } = skills.create(notes);
    const onChange = vi.fn();
    skills.onSkillsChange(onChange);

    const agentOnly = skills.update(id, { invocableBy: 'agent' as const });
    skills.update(id, { invocableBy: 'agent' as const });

    expect(agentOnly).toMatchObject({ invocableBy: 'agent' as const, version: 1 });
    expect(skills.find(id)?.invocableBy).toBe('agent');
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
