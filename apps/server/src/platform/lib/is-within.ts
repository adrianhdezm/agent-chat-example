import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

/** Whether a folder is one of `parents` or in one, wherever links lead. Any of them may not be there yet. */
export function isWithin(folder: string, parents: readonly string[]): boolean {
  const realOf = (wanted: string): string => {
    const absolute = path.resolve(wanted);
    return existsSync(absolute) || path.dirname(absolute) === absolute
      ? realpathSync(absolute)
      : path.join(realOf(path.dirname(absolute)), path.basename(absolute));
  };
  const real = realOf(folder);
  return parents.some((parent) => {
    const steps = path.relative(realOf(parent), real);
    return steps !== '..' && !steps.startsWith(`..${path.sep}`);
  });
}
