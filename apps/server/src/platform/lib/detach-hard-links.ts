import { constants } from 'node:fs';
import { copyFile, lstat, readdir, rename } from 'node:fs/promises';
import path from 'node:path';

/** How many files are looked at together. */
const BATCH = 64;

/**
 * Gives each file in a folder that is a hard link a copy of its own, in its place: a change to it is then no change to the file it was
 * a link to, wherever that is. Links that lead out of the folder by their path stay.
 */
export async function detachHardLinks(folder: string, signal: AbortSignal): Promise<void> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
  for (let start = 0; start < files.length; start += BATCH) {
    signal.throwIfAborted();
    const batch = files.slice(start, start + BATCH);
    await Promise.all(
      batch.map(async (file) => {
        const { nlink } = await lstat(file);
        if (nlink > 1) {
          const copy = `${file}.${crypto.randomUUID()}`;
          await copyFile(file, copy, constants.COPYFILE_FICLONE);
          await rename(copy, file);
        }
      })
    );
  }
}
