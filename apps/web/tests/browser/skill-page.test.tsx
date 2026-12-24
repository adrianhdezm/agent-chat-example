import { useEffect, useReducer } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { Skill, SkillVersion } from '@cortex/protocol';

import { succeeded } from '~/lib/action-result';
import { SkillPage } from '~/pages/skill.page';
import { SKILL_PATH, pathOfSkill } from '~/paths';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { type PendingRequest, skillOf, stubApi } from '../utils/stub-api';
import type { SkillListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const review = skillOf(2, 'code-review');
const notes: Skill = { ...skillOf(1, 'release-notes'), version: 2, files: [{ path: 'style.md', content: 'Short.' }] };
const saved = {
  name: notes.name,
  description: notes.description,
  instructions: notes.instructions,
  files: notes.files,
  invocableBy: 'anyone' as const
};

const first: SkillVersion = {
  version: 1,
  description: 'As it began.',
  instructions: 'Begin.',
  files: [],
  createdAt: '2025-11-09T10:00:00Z'
};
const second: SkillVersion = { ...saved, version: 2, createdAt: '2025-11-10T10:00:00Z' };

/** The skills, as the server tells of them. */
let tell: (skills: readonly Skill[]) => void;

function Screen(stubs: Partial<SkillListStub>) {
  const [skills, setSkills] = useReducer((_skills: readonly Skill[], next: readonly Skill[]) => next, [review, notes]);
  useEffect(() => {
    tell = setSkills;
  }, []);
  return (
    <StubContexts skills={{ skills, ...stubs }}>
      <PageFrame>
        <SkillPage />
      </PageFrame>
    </StubContexts>
  );
}

/** The requests for the versions of the skill, which the page makes itself. */
let requests: PendingRequest[];

const show = (skillId: string, stubs: Partial<SkillListStub> = {}) => {
  requests = stubApi();
  window.history.replaceState(null, '', `#${pathOfSkill(skillId)}`);
  return renderRoutes([
    { path: SKILL_PATH, element: <Screen {...stubs} /> },
    { path: '*', element: <h1>Elsewhere</h1> }
  ]);
};

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });
const versions = page.getByRole('list', { name: 'Versions' }).getByRole('listitem');
const elsewhere = page.getByRole('heading', { name: 'Elsewhere' });

describe('skill-page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('changes a skill from what it is, and says so once it is saved', async () => {
    // Arrange
    const changed = { ...notes, description: 'Writes a changelog.', version: 3 };
    const save = vi.fn(() => {
      tell([review, changed]);
      return Promise.resolve(succeeded(changed));
    });
    await show(notes.id, { save });
    await expect.element(button('Save')).toHaveAttribute('aria-disabled', 'true');

    // Act
    await field('Description').fill('Writes a changelog. ');
    await button('Save').click();

    // Assert
    await expect.element(page.getByText('Saved', { exact: true })).toBeVisible();
    await expect.element(page.getByText('Version 3, 1 file')).toBeVisible();
    await expect.element(button('Save')).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...saved, description: 'Writes a changelog.' }, notes.id);
  });

  it('says who can start the skill, which can be changed and saved', async () => {
    const save = vi.fn(() => Promise.resolve(succeeded(notes)));
    await show(notes.id, { save });
    const choice = (name: string) => page.getByRole('group', { name: 'Who can start it' }).getByRole('radio', { name, exact: true });

    await expect.element(choice('You or the agent')).toBeChecked();
    await expect.element(choice('Only you')).toHaveAccessibleDescription(/The agent is not told of it/);
    await choice('Only you').click();
    await expect.element(choice('You or the agent')).not.toBeChecked();
    await button('Save').click();

    expect(save).toHaveBeenCalledExactlyOnceWith({ ...saved, invocableBy: 'user' as const }, notes.id);
  });

  it('adds a file and takes one out', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(notes)));
    await show(notes.id, { save });
    await expect.element(field('Path of file 1')).toHaveValue('style.md');

    // Act
    await button('Add file').click();
    await field('Path of file 2').fill('scripts/list.sh');
    await field('Content of file 2').fill('git log --oneline');
    await button('Remove file 1').click();
    await expect.element(field('Path of file 1')).toHaveValue('scripts/list.sh');
    await button('Save').click();

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith(
      { ...saved, files: [{ path: 'scripts/list.sh', content: 'git log --oneline' }] },
      notes.id
    );
  });

  it('keeps what was typed, with why, when the skill is none, without asking the server', async () => {
    const save = vi.fn(() => Promise.resolve(succeeded(notes)));
    await show(notes.id, { save });

    await button('Add file').click();
    await button('Save').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('Give file 2 a path, as scripts/check.sh.');
    expect(save).not.toHaveBeenCalled();
  });

  it('lists its versions, the latest first, and puts an earlier one in the form to be saved as the latest', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(notes)));
    await show(notes.id, { save });
    await expect.poll(() => requests.map(({ request }) => request)).toEqual([`GET /api/skills/${notes.id}/versions`]);

    // Act
    requests[0]?.answer([second, first]);
    await expect.element(versions.first()).toMatchTextContent(/^Version 2Latest/);
    expect(button('Restore version 2').elements()).toHaveLength(0);
    await button('Restore version 1').click();

    // Assert
    await expect.element(field('Instructions')).toHaveValue('Begin.');
    await expect.element(field('Instructions')).toHaveFocus();
    await expect.element(field('Description')).toHaveValue('As it began.');
    expect(field('Path of file 1').elements()).toHaveLength(0);
    await button('Save').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...saved, description: 'As it began.', instructions: 'Begin.', files: [] }, notes.id);
  });

  it('reads its versions again once it has a new one', async () => {
    await show(notes.id);
    await expect.poll(() => requests.length).toBe(1);
    requests[0]?.answer([second, first]);
    await expect.element(versions.first()).toMatchTextContent(/^Version 2/);

    tell([review, { ...notes, version: 3 }]);
    await expect.poll(() => requests.length).toBe(2);
    requests[1]?.answer([{ ...second, version: 3 }, second, first]);

    await expect.element(versions.first()).toMatchTextContent(/^Version 3Latest/);
    await expect.element(button('Restore version 2')).toBeVisible();
  });

  it('says that its versions could not be loaded, and loads them when asked again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await show(notes.id);
    await expect.poll(() => requests.length).toBe(1);

    requests[0]?.answer({ status: 'error', message: 'Internal Server Error' }, 500);
    await expect.element(page.getByRole('alert')).toMatchTextContent(/^Could not load the versions/);
    await button('Retry').click();
    await expect.poll(() => requests.length).toBe(2);
    requests[1]?.answer([second, first]);

    await expect.element(versions.first()).toMatchTextContent(/^Version 2/);
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });

  it('deletes the skill only once that is confirmed', async () => {
    const remove = vi.fn(() => Promise.resolve(succeeded()));
    await show(notes.id, { remove });

    await page.getByRole('region', { name: 'Delete this skill' }).getByRole('button', { name: 'Delete skill' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete release-notes?' });
    await expect.element(dialog).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    expect(remove).toHaveBeenCalledExactlyOnceWith(notes.id);
  });

  it('leads back to the skills when its own is gone, also with changes that were not saved', async () => {
    await show(notes.id);
    await field('Description').fill('Writes a changelog.');

    tell([review]);

    await expect.element(elsewhere).toBeVisible();
    expect(window.location.hash).toBe('#/skills');
  });
});
