import { constants } from 'node:fs';
import { copyFile, stat, utimes } from 'node:fs/promises';

/** Copies a file to where there is none, as old as it is: git takes a file for unchanged by whether its index was written later. */
export async function copyWithTimes(from: string, to: string): Promise<void> {
  const { atime, mtime } = await stat(from);
  await copyFile(from, to, constants.COPYFILE_EXCL);
  await utimes(to, atime, mtime);
}
