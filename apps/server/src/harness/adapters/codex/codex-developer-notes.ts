import type { QueryOptions } from '@cortex/codex-agent';

import { NO_SKILLS_TEXT } from './codex.constants.ts';

/**
 * What a session tells its thread of the agent's skills as it opens it. A thread that starts is told of those it has, and of
 * nothing when it has none. A thread that is continued is told only when `skillsNote`, what they are by now, is not what it was told
 * last: of the skills it has, or that it has none any more.
 */
export function codexDeveloperNotesOf(skillsNote: string, toldLast: string | undefined): NonNullable<QueryOptions['developerNotes']> {
  return {
    ...(skillsNote === '' ? {} : { started: skillsNote }),
    ...(skillsNote === (toldLast ?? '') ? {} : { resumed: skillsNote === '' ? NO_SKILLS_TEXT : skillsNote })
  };
}
