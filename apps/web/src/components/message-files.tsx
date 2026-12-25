import type { ThreadFile } from '@cortex/protocol';

import { FileTile } from '~/components/file-tile';
import { useOpenThread } from '~/state/open-thread/open-thread.context';

/** The files that go with a message of the user's, over what it says. */
export function MessageFiles({ files }: { readonly files: readonly ThreadFile[] }) {
  const { threadId } = useOpenThread();
  if (threadId === null) {
    return null;
  }
  return (
    <ul aria-label="Files" className="flex max-w-full flex-wrap justify-end gap-2 self-end">
      {files.map((file) => (
        <li key={file.id} className="max-w-full">
          <FileTile threadId={threadId} file={file} />
        </li>
      ))}
    </ul>
  );
}
