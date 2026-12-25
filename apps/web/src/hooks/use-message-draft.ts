import { MAX_MESSAGE_FILES, MAX_MESSAGE_LENGTH, type ThreadFile } from '@cortex/protocol';

import { useDraft } from '~/hooks/use-draft';
import { useFileUploads } from '~/hooks/use-file-uploads';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

const NO_FILES: readonly ThreadFile[] = [];

/** What is in the message box, whether it can be sent as it is, and what sends it. What is around it, as the connection, is not its to know. */
export function useMessageDraft(threadId: string) {
  const { refusedMessages, editedMessage } = useOpenThread();
  const { send } = useOpenThreadActions();
  const written = useDraft(threadId, refusedMessages, editedMessage);
  const { draft, files, hasSetAside, isRecalled, edit, recall, clear } = written;
  const { add, retry, remove, deleteUnsent } = useFileUploads(threadId, written, editedMessage?.files ?? NO_FILES);

  const content = draft.trim();
  const uploaded = files.flatMap((file) => file.uploaded ?? []);
  const isEmpty = content === '' && files.length === 0;
  // Said in the box rather than cut off by `maxLength`, which would drop the end of a pasted text without a word.
  const isTooLong = content.length > MAX_MESSAGE_LENGTH;
  const hasTooManyFiles = files.length > MAX_MESSAGE_FILES;
  // A file that failed holds the message back too, or it would go without it and say nothing of that.
  const isReady = !isEmpty && uploaded.length === files.length && !isTooLong && !hasTooManyFiles;

  const sendWith = (text: string, sent: readonly ThreadFile[]): void => {
    send(text, { files: sent });
    deleteUnsent(sent);
    clear();
  };

  return {
    draft,
    files,
    hasSetAside,
    isEmpty,
    isTooLong,
    hasTooManyFiles,
    isReady,
    isRecalled,
    edit,
    recall,
    addFiles: add,
    retryFile: retry,
    removeFile: remove,
    submit: () => {
      sendWith(content, uploaded);
    },
    /** Says the message that was taken out of the queue again as it was. */
    cancelEdit: () => {
      if (editedMessage !== null) {
        sendWith(editedMessage.content, editedMessage.files);
      }
    }
  };
}
