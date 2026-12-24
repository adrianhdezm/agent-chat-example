import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { useSkillList, useSkillListActions } from '~/state/skill-list/skill-list.context';
import { SkillListProvider } from '~/state/skill-list/skill-list.provider';

import { skillOf, stubApi } from '../utils/stub-api';
import { OfflineConnection } from '../utils/stub-contexts';

const notes = skillOf(1, 'release-notes');
const input = {
  name: notes.name,
  description: notes.description,
  instructions: notes.instructions,
  files: [],
  invocableBy: 'anyone' as const
};
const onSaved = vi.fn();

function Screen() {
  const { skills } = useSkillList();
  const { refresh, save } = useSkillListActions();
  return (
    <>
      <button onClick={() => void refresh()}>Refresh</button>
      <button onClick={() => void save(input).then(onSaved)}>Create</button>
      <button onClick={() => void save(input, notes.id).then(onSaved)}>Change</button>
      <output>{skills.map(({ name, version }) => `${name} ${String(version)}`).join(', ')}</output>
    </>
  );
}

const Providers = ({ children }: { readonly children: ReactNode }) => (
  <OfflineConnection>
    <SkillListProvider>{children}</SkillListProvider>
  </OfflineConnection>
);

const shown = () => page.getByRole('status').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('skill-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    onSaved.mockClear();
  });

  it('creates a skill, then changes it where it is, and shows what the server answers each time', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    // Act and assert
    await click('Create');
    requests[0]?.answer(notes, 201);
    await expect.poll(shown).toBe('release-notes 1');
    await click('Change');
    requests[1]?.answer({ ...notes, version: 2 });
    await expect.poll(shown).toBe('release-notes 2');
    expect(requests.map(({ request }) => request)).toEqual(['POST /api/skills', `PATCH /api/skills/${notes.id}`]);
  });

  it.each([
    [
      'what the server says of a refusal',
      409,
      'There is already a skill named release-notes',
      'There is already a skill named release-notes'
    ],
    ['its own words for a failure', 500, 'Internal Server Error', 'Could not save the skill']
  ])('answers a save with %s', async (_case, status, message, expected) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Create');
    requests[0]?.answer({ status: 'error', message }, status);

    await vi.waitFor(() => {
      expect(onSaved).toHaveBeenCalledExactlyOnceWith({ ok: false, message: expected });
    });
  });
});
