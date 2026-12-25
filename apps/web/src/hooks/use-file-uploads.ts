import { type RefObject, useEffect, useRef } from 'react';

import { MAX_FILE_BYTES, MAX_MESSAGE_FILES, type ThreadFile, fileNameSchema } from '@cortex/protocol';

import { formatFileSize } from '~/helpers/thread-file.helper';
import type { DraftFile, useDraft } from '~/hooks/use-draft';
import { showError } from '~/lib/error-toast';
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
  /** Adds as many as still go with the message, and says when that is not all. */
  readonly add: (files: readonly File[]) => void;
  /** Tries one that failed again. */
  readonly retry: (file: DraftFile) => void;
  /** Takes one out of the box, and out of the thread unless it came with the message that is edited: that can still be sent as it was. */
  readonly remove: (file: DraftFile) => void;
  /** Takes out of the thread what was in the box and did not go with the message that was just sent. */
  readonly deleteUnsent: (sent: readonly ThreadFile[]) => void;
}

/** Why the server would not take a file, now or if it is tried again. */
function refusalOf({ name, size }: File): string | null {
  if (size > MAX_FILE_BYTES) {
    return `Larger than ${formatFileSize(MAX_FILE_BYTES)}`;
  }
  return fileNameSchema.safeParse(name).success ? null : 'Rename it: too long, or an odd character';
}

/** Those under way, by the keys of their files, which are given up as the message box goes away. */
function useUploads(): RefObject<Map<string, AbortController>> {
  const uploads = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const underWay = uploads.current;
    return () => {
      for (const upload of underWay.values()) {
        upload.abort();
      }
    };
  }, []);

  return uploads;
}

/**
 * Uploads the files of the message box as they are added, each on its own, so that one that fails leaves the others alone and all is
 * there by the time the message is sent. One that is still on its way as the box goes away, as another thread is opened, is given up.
 */
export function useFileUploads(
  threadId: string,
  { files, changeFiles }: Pick<ReturnType<typeof useDraft>, 'files' | 'changeFiles'>,
  editedFiles: readonly ThreadFile[]
): FileUploads {
  const uploads = useUploads();

  const upload = async (key: string, source: File): Promise<void> => {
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
    const taken = sources.slice(0, Math.max(0, MAX_MESSAGE_FILES - files.length));
    if (taken.length < sources.length) {
      const left = sources.length - taken.length;
      showError(`A message takes ${String(MAX_MESSAGE_FILES)} files. ${String(left)} ${left === 1 ? 'was' : 'were'} left out.`);
    }
    const added = taken.map((source) => {
      const error = refusalOf(source);
      return {
        key: crypto.randomUUID(),
        name: source.name,
        size: source.size,
        uploaded: null,
        error,
        source: error === null ? source : null
      };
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
    if (uploaded !== null && !editedFiles.some(({ id }) => id === uploaded.id)) {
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
      deleteFile(threadId, file);
    }
  };

  return { add, retry, remove, deleteUnsent };
}
