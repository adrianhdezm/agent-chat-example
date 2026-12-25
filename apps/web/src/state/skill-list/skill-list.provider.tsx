import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import type { NewSkill, ServerEvent } from '@cortex/protocol';

import { t } from '~/i18n/i18n';
import { failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { SkillService } from '~/services/skill.service';
import { refreshList } from '~/state/refresh-lists';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { SkillListActionsContext, SkillListContext } from '~/state/skill-list/skill-list.context';
import { emptySkillList, skillListReducer } from '~/state/skill-list/skill-list.reducer';
import { useListRefresh } from '~/state/use-list-refresh';

/** The events after which the skills are read again. */
const REFRESH_EVENTS: readonly ServerEvent['type'][] = ['connected', 'skills_changed'];

const skillService = new SkillService();

async function loadSkills() {
  const skills = await skillService.list();
  return { type: 'loaded' as const, skills };
}

/** Holds the skills and the requests that change them, and reads them again when the server says they changed. */
export function SkillListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(skillListReducer, emptySkillList);
  const { refresh, markChanged } = useListRefresh(loadSkills, dispatch, t('skills.loadError'));

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  // Its form says why it could not, so it shows no toast.
  const save = useCallback(
    async (input: NewSkill, skillId?: string) => {
      try {
        const skill = await (skillId === undefined ? skillService.create(input) : skillService.update(skillId, input));
        markChanged();
        dispatch({ type: 'saved', skill });
        return succeeded(skill);
      } catch (err) {
        console.error('Could not save the skill', err);
        return failed(err instanceof HttpError && err.status < 500 ? err.message : t('skills.saveError'));
      }
    },
    [markChanged]
  );

  const remove = useCallback(
    async (skillId: string) => {
      try {
        await skillService.delete(skillId);
        markChanged();
        dispatch({ type: 'deleted', skillId });
        return succeeded();
      } catch (err) {
        console.error('Could not delete the skill', err);
        showError(t('skills.deleteError'));
        return failed(t('skills.deleteError'));
      }
    },
    [markChanged]
  );

  const actions = useMemo(() => ({ refresh, save, remove }), [refresh, save, remove]);

  return (
    <SkillListContext value={state}>
      <SkillListActionsContext value={actions}>{children}</SkillListActionsContext>
    </SkillListContext>
  );
}
