import type { Skill } from '@cortex/protocol';

/** The skills an agent can be given. */
export interface SkillListState {
  /** Whether the server's skills are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** By name. */
  readonly skills: readonly Skill[];
  /** Why they could not be loaded, when the status is `failed`. */
  readonly error: string | null;
}

export type SkillListAction =
  | { readonly type: 'loaded'; readonly skills: readonly Skill[] }
  | { readonly type: 'saved'; readonly skill: Skill }
  | { readonly type: 'deleted'; readonly skillId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptySkillList: SkillListState = { status: 'loading', skills: [], error: null };

/** Their names have only lowercase letters, digits and hyphens, so the order is the same everywhere. */
function byName(one: Skill, other: Skill): number {
  return one.name < other.name ? -1 : Number(one.name > other.name);
}

/** Once the skills are in, they stay as they are when they cannot be read again. */
export function skillListReducer(state: SkillListState, action: SkillListAction): SkillListState {
  switch (action.type) {
    case 'loaded':
      return { status: 'ready', skills: action.skills.toSorted(byName), error: null };
    case 'saved': {
      const others = state.skills.filter(({ id }) => id !== action.skill.id);
      return { ...state, skills: [...others, action.skill].toSorted(byName) };
    }
    case 'deleted':
      return { ...state, skills: state.skills.filter(({ id }) => id !== action.skillId) };
    case 'failed':
      return state.status === 'ready' ? state : { ...state, status: 'failed', error: action.error };
  }
}
