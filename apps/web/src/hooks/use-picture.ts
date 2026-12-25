import { useReducer } from 'react';

import type { ThreadFile } from '@cortex/protocol';

import { isPicture } from '~/helpers/thread-file.helper';

interface Picture {
  readonly isShown: boolean;
  /** For the `img` that shows it. */
  readonly onError: () => void;
}

/** Whether a file is shown as a picture. One that says it is a picture is not, once the browser finds that it cannot show it. */
export function usePicture(file: ThreadFile): Picture {
  const [brokenId, setBrokenId] = useReducer((_brokenId: string | null, next: string) => next, null);
  return {
    isShown: isPicture(file) && brokenId !== file.id,
    onError: () => {
      setBrokenId(file.id);
    }
  };
}
