import type { Skill } from '@cortex/protocol';

/** Which version a skill is at and how many files it has, as `Version 3, 2 files`. */
export function describeSkill({ version, files }: Pick<Skill, 'version' | 'files'>): string {
  const fileCount = files.length === 1 ? '1 file' : `${String(files.length)} files`;
  return files.length === 0 ? `Version ${String(version)}` : `Version ${String(version)}, ${fileCount}`;
}
