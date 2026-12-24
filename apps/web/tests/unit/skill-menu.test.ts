import { describe, expect, it } from 'vitest';

import { type SkillMenuState, closedSkillMenu, skillMenuReducer, skillMenuView } from '~/hooks/use-skill-menu';

const skills = ['code-review', 'release-notes', 'review-notes'].map((name) => ({
  id: name,
  version: 1,
  name,
  description: `What ${name} does.`,
  invocableBy: 'anyone' as const
}));

/** The menu once the text was typed, with the caret at its end. */
const typed = (text: string, state: SkillMenuState = closedSkillMenu) =>
  skillMenuReducer(state, { type: 'caret_moved', caret: text.length });
const view = (text: string, state: SkillMenuState = typed(text)) => skillMenuView(state, text, skills);

describe('skill-menu', () => {
  it('is open while a name is being typed that a skill fits, with the first of them marked', () => {
    expect(view('use /re')).toMatchObject({ isOpen: true, markedIndex: 0 });
    expect(view('use /re').options.map(({ name }) => name)).toEqual(['release-notes', 'review-notes', 'code-review']);
  });

  it.each([
    ['nothing is being typed', 'use this'],
    ['no skill fits what was typed', '/deploy'],
    ['the name is finished', '/release-notes ']
  ])('is closed when %s', (_case, text) => {
    expect(view(text).isOpen).toBe(false);
  });

  it('is closed without skills', () => {
    expect(skillMenuView(typed('/'), '/', []).isOpen).toBe(false);
  });

  it('stays closed on the name it was closed on, and opens again once that changes', () => {
    const { mention } = view('/re');
    const dismissed = skillMenuReducer(typed('/re'), { type: 'dismissed', mention: mention ?? '' });

    expect(view('/re', dismissed).isOpen).toBe(false);
    expect(view('/rel', typed('/rel', dismissed)).isOpen).toBe(true);
  });

  it('marks a skill for the name being typed, and the first again for another', () => {
    const { mention } = view('/re');
    const marked = skillMenuReducer(typed('/re'), { type: 'marked', mention: mention ?? '', index: 2 });

    expect(view('/re', marked).markedIndex).toBe(2);
    expect(view('/rev', typed('/rev', marked)).markedIndex).toBe(0);
  });

  it('follows the caret, which can be before the end of the text and never past it', () => {
    const inside = skillMenuReducer(closedSkillMenu, { type: 'caret_moved', caret: 3 });
    const past = skillMenuReducer(closedSkillMenu, { type: 'caret_moved', caret: 99 });

    expect(skillMenuView(inside, '/release-notes', skills).typed).toEqual({ start: 0, query: 're' });
    expect(skillMenuView(past, '/re', skills).typed).toEqual({ start: 0, query: 're' });
  });
});
