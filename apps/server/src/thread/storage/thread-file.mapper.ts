import type { ThreadFile } from '@cortex/protocol';

import type { ThreadFileModel } from './thread-file.schema.ts';

/** A file as the clients get it. */
export function toThreadFile({ id, filename, contentType, size }: ThreadFileModel): ThreadFile {
  return { id, filename, contentType, size };
}

/** The files of a message of a thread, in the order they were given: none for one without a `send`, as what the agent said. */
export type FilesOf = (message: { readonly commandId: string | null }) => ThreadFile[];

/** Finds the files of each message among those of its thread. */
export function toFilesOf(files: readonly ThreadFileModel[]): FilesOf {
  const byMessage = Map.groupBy(files, ({ commandId }) => commandId);
  return ({ commandId }) => (commandId === null ? [] : (byMessage.get(commandId) ?? []).map(toThreadFile));
}
