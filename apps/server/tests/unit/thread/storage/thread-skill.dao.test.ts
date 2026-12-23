import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { CreateThreadSkillInput } from '../../../../src/thread/storage/thread-skill.schema.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

function skillNamed(name: string, version = 1): CreateThreadSkillInput {
  return {
    skillId: '11111111-1111-4111-8111-111111111111',
    version,
    name,
    description: `What ${name} does.`,
    instructions: `How to do ${name}.`,
    files: [{ path: 'notes.md', content: 'Short.' }]
  };
}

describe('thread-skill.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('gives a thread its skills in place of those it had, and lists them by name', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadSkillDao.replace({ threadId, skills: [skillNamed('release-notes'), skillNamed('old')] });

    daos.threadSkillDao.replace({ threadId, skills: [skillNamed('release-notes', 2), skillNamed('code-review')] });

    expect(daos.threadSkillDao.listByThread({ threadId })).toMatchObject([
      { name: 'code-review', version: 1 },
      { name: 'release-notes', version: 2, files: [{ path: 'notes.md', content: 'Short.' }] }
    ]);
  });

  it('leaves a thread with none, and the skills of another as they are', () => {
    const [one, other] = [seedThread(daos).id, seedThread(daos).id];
    daos.threadSkillDao.replace({ threadId: one, skills: [skillNamed('release-notes')] });
    daos.threadSkillDao.replace({ threadId: other, skills: [skillNamed('release-notes')] });

    daos.threadSkillDao.replace({ threadId: one, skills: [] });

    expect(daos.threadSkillDao.listByThread({ threadId: one })).toEqual([]);
    expect(daos.threadSkillDao.listByThread({ threadId: other })).toHaveLength(1);
  });

  it('keeps what a thread had when the skills to give it cannot all be kept', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadSkillDao.replace({ threadId, skills: [skillNamed('release-notes')] });

    expect(() => {
      daos.threadSkillDao.replace({ threadId, skills: [skillNamed('code-review'), skillNamed('code-review')] });
    }).toThrow();
    expect(daos.threadSkillDao.listByThread({ threadId }).map(({ name }) => name)).toEqual(['release-notes']);
  });

  it('forgets the skills of a thread with the thread', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadSkillDao.replace({ threadId, skills: [skillNamed('release-notes')] });

    daos.threadDao.delete({ id: threadId });

    expect(daos.threadSkillDao.listByThread({ threadId })).toEqual([]);
  });
});
