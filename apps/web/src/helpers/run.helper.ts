import { type Effort, MODEL_NAME, type ModelId } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** What a turn runs with: its model, and the effort that model works with, which is none for a model that takes none. */
export interface Run {
  readonly model: ModelId;
  readonly effort: Effort | null;
}

/** What differs from one run to the next: the model, the effort, or both. */
export interface RunChange {
  readonly model?: ModelId;
  readonly effort?: Effort;
}

/** What a thread is switched to when it goes from one run to another, or null when they are alike. Going to no effort is the model's change alone. */
export function runChange(from: Run, to: Run): RunChange | null {
  const change: RunChange = {
    ...(to.model === from.model ? {} : { model: to.model }),
    ...(to.effort === from.effort || to.effort === null ? {} : { effort: to.effort })
  };
  return change.model === undefined && change.effort === undefined ? null : change;
}

/** What a thread is switched to, in words, such as `Opus 5, high effort`. */
export function formatRunChange({ model, effort }: RunChange): string {
  return [model && MODEL_NAME[model], effort && t(`run.withEffort.${effort}`)].filter((part) => part !== undefined).join(', ');
}

/** What a turn runs with, by name, such as `Opus 5 · High`. */
export function formatRun({ model, effort }: Run): string {
  return effort === null ? MODEL_NAME[model] : `${MODEL_NAME[model]} · ${t(`run.effort.${effort}`)}`;
}
