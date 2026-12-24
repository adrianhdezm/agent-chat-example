import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const KEY_BYTES = 32;

/**
 * The key kept in the file, made the first time. Only this user's account may read the file. Throws when it cannot be read or made, or
 * holds something else: it is never written over, as what was encrypted with it would be lost.
 */
export function loadKey(file: string): Buffer {
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    // Written whole under another name, then given its own unless there is one by now: two servers that start at once share a key.
    const draft = `${file}.${crypto.randomUUID()}`;
    try {
      writeFileSync(draft, randomBytes(KEY_BYTES), { mode: 0o600, flag: 'wx', flush: true });
      linkSync(draft, file);
    } catch (err) {
      if (!existsSync(file)) {
        throw err;
      }
    } finally {
      rmSync(draft, { force: true });
    }
  }
  // Also when it was copied here, as from a backup, by something that lets others read it.
  chmodSync(file, 0o600);
  const key = readFileSync(file);
  if (key.length !== KEY_BYTES) {
    throw new Error(`${file} is not a key of ${String(KEY_BYTES)} bytes`);
  }
  return key;
}
