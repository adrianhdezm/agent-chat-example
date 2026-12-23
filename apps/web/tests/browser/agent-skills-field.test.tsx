import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { AgentSkillsField } from '~/components/agent-skills-field';

import { skillOf } from '../utils/stub-api';
import type { SkillListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const [review, notes] = [skillOf(2, 'code-review'), skillOf(1, 'release-notes')];

const show = (skillIds: readonly string[], skills: Partial<SkillListStub>, onEdit = vi.fn()) =>
  render(
    <StubContexts skills={skills}>
      <AgentSkillsField skillIds={skillIds} onEdit={onEdit} />
    </StubContexts>
  );

describe('agent-skills-field', () => {
  it.each([
    ['there are none yet', { skills: [] }, /^There are none yet/],
    ['they are still loading', { skills: [], status: 'loading' }, 'Loading the skills…'],
    ['they could not be loaded', { skills: [], status: 'failed' }, 'The skills could not be loaded.']
  ] as const)('says so when %s, and offers none', async (_case, skills, said) => {
    await show([], skills);

    await expect.element(page.getByRole('group', { name: 'Skills' }).getByText(said)).toBeVisible();
    expect(page.getByRole('checkbox').elements()).toHaveLength(0);
  });

  it('leaves out a skill the agent has that is gone since, once another is picked', async () => {
    const onEdit = vi.fn();
    await show(['00000000-0000-4000-8000-00000000gone', notes.id], { skills: [review, notes] }, onEdit);

    await page.getByRole('checkbox', { name: 'code-review' }).click();

    expect(onEdit).toHaveBeenCalledExactlyOnceWith([review.id, notes.id]);
  });
});
