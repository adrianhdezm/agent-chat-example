import { useReducer } from 'react';

import { warningOf } from '~/helpers/unsaved-work.helper';
import { fetchUnsavedWork } from '~/services/thread.service';

interface UnsavedWorkCheck {
  /** What to say before the thread is deleted; undefined when nothing would be lost, or that is not known yet. */
  readonly warning: string | undefined;
  readonly check: () => Promise<void>;
}

/** Whether a thread has work that deleting it would lose, once that is asked for. */
export function useUnsavedWork(threadId: string): UnsavedWorkCheck {
  const [warning, setWarning] = useReducer((_warning: string | undefined, next: string | undefined) => next, undefined);

  const check = async (): Promise<void> => {
    try {
      const work = await fetchUnsavedWork(threadId);
      setWarning(warningOf(work));
    } catch (err) {
      console.error('Could not look for unsaved work', err);
      setWarning('It could not be checked whether its files have work that is nowhere else.');
    }
  };

  return { warning, check };
}
