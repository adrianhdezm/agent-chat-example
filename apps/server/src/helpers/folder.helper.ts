import os from 'node:os';
import path from 'node:path';

/** The absolute path of a folder set in `.env`: from `root` unless it is absolute, with `~` as the home folder, which only a shell expands. */
export function resolveFolder(root: string, folder: string): string {
  const [first, ...rest] = folder.split('/');
  return first === '~' ? path.join(os.homedir(), ...rest) : path.resolve(root, folder);
}
