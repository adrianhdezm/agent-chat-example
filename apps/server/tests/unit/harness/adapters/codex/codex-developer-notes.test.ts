import { describe, expect, it } from 'vitest';

import { codexDeveloperNotesOf } from '../../../../../src/harness/adapters/codex/codex-developer-notes.ts';
import { NO_SKILLS_TEXT } from '../../../../../src/harness/adapters/codex/codex.constants.ts';

describe('codex-developer-notes', () => {
  it('tells a thread that starts of the skills it has, and one that is continued when it was told of none', () => {
    expect(codexDeveloperNotesOf('the skills', undefined)).toEqual({ started: 'the skills', resumed: 'the skills' });
  });

  it('tells a thread that is continued of its skills again only when they are others than it was told last', () => {
    expect(codexDeveloperNotesOf('the skills', 'the skills')).toEqual({ started: 'the skills' });
    expect(codexDeveloperNotesOf('other skills', 'the skills')).toEqual({ started: 'other skills', resumed: 'other skills' });
  });

  it('tells a thread that was told of skills that it has none any more, and one that never was nothing', () => {
    expect(codexDeveloperNotesOf('', 'the skills')).toEqual({ resumed: NO_SKILLS_TEXT });
    expect(codexDeveloperNotesOf('', undefined)).toEqual({});
  });
});
