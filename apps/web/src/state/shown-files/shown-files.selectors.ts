import type { ThreadFile } from '@cortex/protocol';

import type { OpenThreadState } from '~/state/open-thread/open-thread.reducer';
import type { ShownFilesState } from '~/state/shown-files/shown-files.reducer';

/** Whether these files are the ones that are shown. */
export function areShown({ files }: Pick<ShownFilesState, 'files'>, asked: readonly ThreadFile[]): boolean {
  return files.length === asked.length && files.every(({ id }, index) => id === asked[index]?.id);
}

/** Those of the shown files that are still in the thread: a message that is rewound or taken out of the queue takes its own along. */
export function filesStillThere(
  { files, areSent }: Pick<ShownFilesState, 'files' | 'areSent'>,
  { entries, queuedMessages }: Pick<OpenThreadState, 'entries' | 'queuedMessages'>
): readonly ThreadFile[] {
  if (!areSent) {
    return files;
  }
  const said = entries.flatMap((entry) => (entry.role === 'user' ? (entry.files ?? []) : []));
  const ids = new Set([...said, ...queuedMessages.flatMap((message) => message.files)].map(({ id }) => id));
  return files.filter(({ id }) => ids.has(id));
}
