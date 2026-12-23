import { useCallback, useEffect, useReducer } from 'react';

import type { Skill, SkillVersion } from '@cortex/protocol';

import { SkillService } from '~/services/skill.service';

/** The versions of one skill, as they were read. */
export interface SkillVersionsState {
  readonly status: 'loading' | 'ready' | 'failed';
  /** The latest first. Once they are in, they stay when they cannot be read again. */
  readonly versions: readonly SkillVersion[];
}

export type SkillVersionsAction = { readonly type: 'loaded'; readonly versions: readonly SkillVersion[] } | { readonly type: 'failed' };

export const noSkillVersions: SkillVersionsState = { status: 'loading', versions: [] };

export function skillVersionsReducer(state: SkillVersionsState, action: SkillVersionsAction): SkillVersionsState {
  switch (action.type) {
    case 'loaded':
      return { status: 'ready', versions: action.versions };
    case 'failed':
      return { ...state, status: 'failed' };
  }
}

const skillService = new SkillService();

export interface SkillVersions extends SkillVersionsState {
  readonly retry: () => Promise<void>;
}

/** What the skill said at each time, read again whenever it has a new version. */
export function useSkillVersions({ id, version }: Pick<Skill, 'id' | 'version'>): SkillVersions {
  const [state, dispatch] = useReducer(skillVersionsReducer, noSkillVersions);

  const load = useCallback(
    async (isCurrent: () => boolean = () => true): Promise<void> => {
      try {
        const versions = await skillService.versions(id);
        if (isCurrent()) {
          dispatch({ type: 'loaded', versions });
        }
      } catch (err) {
        console.error('Could not load the versions of the skill', err);
        if (isCurrent()) {
          dispatch({ type: 'failed' });
        }
      }
    },
    [id]
  );

  useEffect(() => {
    let isCurrent = true;
    void load(() => isCurrent);
    return () => {
      isCurrent = false;
    };
    // The number of its latest version is not read here: a new one is why they are read again.
  }, [load, version]);

  return { ...state, retry: load };
}
