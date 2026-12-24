import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { Skill } from '@cortex/protocol';

import { failed, succeeded } from '~/lib/action-result';
import { SkillsPage } from '~/pages/skills.page';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { skillOf } from '../utils/stub-api';
import type { SkillListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const notes: Skill = { ...skillOf(1, 'release-notes'), version: 3, files: [{ path: 'style.md', content: 'Short.' }] };
const review = skillOf(2, 'code-review');

const show = (skills: Partial<SkillListStub> = {}) =>
  renderRoutes([
    {
      path: '*',
      element: (
        <StubContexts skills={{ skills: [review, notes], ...skills }}>
          <PageFrame>
            <SkillsPage />
          </PageFrame>
        </StubContexts>
      )
    }
  ]);

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });
const card = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });

describe('skills-page', () => {
  it('shows each skill on a card that leads to its page', async () => {
    await show();

    await expect.element(card('release-notes')).toHaveTextContent('release-notesVersion 3, 1 fileWhat release-notes does.');
    await expect.element(card('code-review')).toHaveTextContent('code-reviewVersion 1What code-review does.');
    await card('release-notes').getByText('What release-notes does.', { exact: true }).click({ force: true });

    await expect.poll(() => window.location.hash).toBe(`#/skills/${notes.id}`);
  });

  it.each([
    ['agent', 'Agent only'],
    ['user', 'User only']
  ] as const)('marks a skill that only the %s can start', async (invocableBy, mark) => {
    await show({ skills: [review, { ...notes, invocableBy }] });

    await expect.element(card('release-notes').getByText(mark)).toBeVisible();
    expect(card('code-review').getByText(mark).elements()).toHaveLength(0);
  });

  it('says that there are none yet, once the server said so', async () => {
    await show({ skills: [] });

    await expect.element(page.getByText('No skills yet')).toBeVisible();
  });

  it('says nothing of how many there are while they load', async () => {
    await show({ skills: [], status: 'loading' });

    await expect.element(page.getByRole('status')).toHaveTextContent('Loading skills');
    expect(page.getByText('No skills yet').elements()).toHaveLength(0);
  });

  it('makes a skill with a file in a dialog, ready to type in, which closes once it is saved', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(notes)));
    await show({ save });

    // Act
    await button('New skill').click();
    await expect.element(field('Name')).toHaveFocus();
    await field('Name').fill('docs ');
    await field('Description').fill('Writes the docs.');
    await field('Instructions').fill('# Docs\n\nRead `style.md` first.');
    await button('Add file').click();
    await field('Path of file 1').fill('style.md');
    await field('Content of file 1').fill('Short sentences.');
    await button('Create').click();

    // Assert
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(save).toHaveBeenCalledExactlyOnceWith(
      {
        name: 'docs',
        description: 'Writes the docs.',
        instructions: '# Docs\n\nRead `style.md` first.',
        files: [{ path: 'style.md', content: 'Short sentences.' }],
        invocableBy: 'anyone'
      },
      undefined
    );
  });

  it('stays in the dialog with why when the skill is none, without asking the server', async () => {
    const save = vi.fn(() => Promise.resolve(succeeded(notes)));
    await show({ save });

    await button('New skill').click();
    await field('Name').fill('Release Notes');
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toMatchTextContent(/^Name the skill in lowercase letters/);
    await expect.element(field('Name')).toHaveValue('Release Notes');
    expect(save).not.toHaveBeenCalled();
  });

  it('stays in the dialog with why when the server refuses', async () => {
    await show({ save: () => Promise.resolve(failed('There is already a skill named code-review')) });

    await button('New skill').click();
    await field('Name').fill('code-review');
    await field('Description').fill('Reviews code.');
    await field('Instructions').fill('Read the diff.');
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already a skill named code-review');
    await expect.element(field('Name')).toHaveValue('code-review');
  });
});
