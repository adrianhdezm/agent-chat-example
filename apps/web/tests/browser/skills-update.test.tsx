import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { SkillsUpdate } from '~/components/skills-update';
import { noOpenThread } from '~/state/open-thread/open-thread.reducer';

import { claude, skillOf, threadOf } from '../utils/stub-api';
import { type OpenThreadStub, type SkillListStub, StubContexts } from '../utils/stub-contexts';

const notes = skillOf(1, 'release-notes');
/** A thread that has begun, with the first version of a skill that is at its second by now. */
const begun = { ...threadOf(1, 'Plans'), skills: [notes] };
const open = { ...noOpenThread, threadId: begun.id, status: 'idle', entries: [{ role: 'user', content: 'hi' }] } as const;

const show = (stubs: Partial<OpenThreadStub> = {}, skills: Partial<SkillListStub> = {}) =>
  render(
    <StubContexts
      threads={{ threads: [begun] }}
      agents={{ agents: [{ ...claude, skillIds: [notes.id] }] }}
      skills={{ skills: [{ ...notes, version: 2 }], ...skills }}
      open={{ ...open, ...stubs }}
    >
      <SkillsUpdate />
    </StubContexts>
  );
const button = page.getByRole('button', { name: 'Update skills' });

describe('skills-update', () => {
  it('says what changed of the skills since the thread took them, and has the thread take them again', async () => {
    const updateSkills = vi.fn();
    await show({ updateSkills });

    await expect.element(page.getByText('Skills changed since this thread took them: release-notes updated')).toBeVisible();
    await button.click();

    expect(updateSkills).toHaveBeenCalledOnce();
  });

  it.each([
    ['the skills are those the thread took', {}, { skills: [notes] }],
    ['nothing was said yet', { entries: [] }, {}],
    ['the agent works', { status: 'working' }, {}],
    ['another model is picked, whose first message takes them', { chosenModel: 'claude-opus-5-6' }, {}],
    ['the server cannot be reached', { isConnected: false }, {}],
    ['the skills are not in yet', {}, { skills: [], status: 'loading' }]
  ] as const)('says nothing while %s', async (_case, stubs, skills) => {
    await show(stubs, skills);

    expect(button.elements()).toHaveLength(0);
  });
});
