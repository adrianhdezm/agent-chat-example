import { type RefObject, useEffect, useRef } from 'react';

import { MAX_FILE_BYTES, type ThreadFile } from '@cortex/protocol';

import { formatFileSize } from '~/helpers/thread-file.helper';
import type { DraftFile, useDraft } from '~/hooks/use-draft';
import { reasonOf } from '~/lib/http-error';
import { ThreadFileService } from '~/services/thread-file.service';

const threadFileService = new ThreadFileService();

/** Takes a file out of the thread. One that stays all the same is in nobody's way, and goes with the thread. */
function deleteFile(threadId: string, { id }: ThreadFile): void {
  threadFileService.delete(threadId, id).catch((err: unknown) => {
    console.error('Could not delete a file', err);
  });
}

interface FileUploads {
  readonly add: (files: readonly File[]) => void;
  /** Tries one that failed again. */
  readonly retry: (file: DraftFile) => void;
  /** Takes one out of the box, and out of the thread unless it came with the message that is edited: that can still be sent as it was. */
  readonly remove: (file: DraftFile) => void;
  /** Takes out of the thread what was in the box and did not go with the message that was just sent. */
  readonly deleteUnsent: (sent: readonly ThreadFile[]) => void;
}

interface InBox extends Pick<ReturnType<typeof useDraft>, 'files' | 'filesSetAside'> {
  /** Those under way, by the keys of their files. */
  readonly uploads: RefObject<Map<string, AbortController>>;
}

/** Ends the uploads as the message box goes away, and takes what was in it out of the thread. */
function useCleanUp(threadId: string | null, { uploads, files, filesSetAside }: InBox): void {
  const inBox = useRef<readonly DraftFile[]>([]);

  useEffect(() => {
    inBox.current = [...files, ...filesSetAside];
  }, [files, filesSetAside]);

  useEffect(() => {
    const underWay = uploads.current;
    return () => {
      for (const upload of underWay.values()) {
        upload.abort();
      }
      const uploaded = inBox.current.flatMap((file) => file.uploaded ?? []);
      for (const file of uploaded) {
        if (threadId !== null) {
          deleteFile(threadId, file);
        }
      }
    };
  }, [threadId, uploads]);
}

/**
 * Uploads the files of the message box as they are added, each on its own, so that one that fails leaves the others alone and all is
 * there by the time the message is sent. What is in the box as it goes away, as another thread is opened, is deleted with it.
 */
export function useFileUploads(
  threadId: string | null,
  { files, filesSetAside, changeFiles }: Pick<ReturnType<typeof useDraft>, 'files' | 'filesSetAside' | 'changeFiles'>,
  editedFiles: readonly ThreadFile[]
): FileUploads {
  const uploads = useRef(new Map<string, AbortController>());
  useCleanUp(threadId, { uploads, files, filesSetAside });

  const upload = async (key: string, source: File): Promise<void> => {
    if (threadId === null) {
      return;
    }
    const controller = new AbortController();
    uploads.current.set(key, controller);
    try {
      const uploaded = await threadFileService.add(threadId, source, controller.signal);
      changeFiles({ type: 'file_changed', key, change: { uploaded, error: null } });
    } catch (err) {
      // Nobody waits for one that was removed.
      if (!controller.signal.aborted) {
        console.error('Could not upload a file', err);
        changeFiles({ type: 'file_changed', key, change: { uploaded: null, error: reasonOf(err, 'Could not be uploaded') } });
      }
    } finally {
      uploads.current.delete(key);
    }
  };

  const add = (sources: readonly File[]): void => {
    const added = sources.map((source) => {
      const { name, size } = source;
      const isTooLarge = size > MAX_FILE_BYTES;
      const error = isTooLarge ? `Larger than ${formatFileSize(MAX_FILE_BYTES)}` : null;
      return { key: crypto.randomUUID(), name, size, uploaded: null, error, source: isTooLarge ? null : source };
    });
    changeFiles({ type: 'files_added', files: added });
    for (const { key, source } of added) {
      if (source !== null) {
        void upload(key, source);
      }
    }
  };

  const retry = ({ key, source }: DraftFile): void => {
    if (source !== null) {
      changeFiles({ type: 'file_changed', key, change: { uploaded: null, error: null } });
      void upload(key, source);
    }
  };

  const remove = ({ key, uploaded }: DraftFile): void => {
    uploads.current.get(key)?.abort();
    changeFiles({ type: 'file_removed', key });
    if (threadId !== null && uploaded !== null && !editedFiles.some(({ id }) => id === uploaded.id)) {
      deleteFile(threadId, uploaded);
    }
  };

  const deleteUnsent = (sent: readonly ThreadFile[]): void => {
    for (const { key } of files) {
      uploads.current.get(key)?.abort();
    }
    const known = new Map([...editedFiles, ...files.flatMap(({ uploaded }) => uploaded ?? [])].map((file) => [file.id, file]));
    const unsent = [...known.values()].filter(({ id }) => !sent.some((file) => file.id === id));
    for (const file of unsent) {
      if (threadId !== null) {
        deleteFile(threadId, file);
      }
    }
  };

  return { add, retry, remove, deleteUnsent };
}
