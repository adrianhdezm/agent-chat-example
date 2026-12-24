import { type FileDiffMetadata, processFile } from '@pierre/diffs';
import { FileDiff as DiffView } from '@pierre/diffs/react';
import { useMemo } from 'react';

import type { ChangedFile } from '@cortex/protocol';

const OPTIONS = {
  theme: { light: 'github-light', dark: 'github-dark' },
  themeType: 'system',
  diffStyle: 'unified',
  overflow: 'wrap',
  hunkSeparators: 'simple',
  disableFileHeader: true
} as const;

const TYPES = { added: 'new', modified: 'change', renamed: 'rename-changed', deleted: 'deleted' } as const;

interface FileDiffProps {
  readonly file: Pick<ChangedFile, 'path' | 'change'>;
  readonly hunks: string;
}

/** The lines of a file that changed, with their numbers and the colours of its language. Imported only once one is shown, as it is big. */
export default function FileDiff({ file: { path, change }, hunks }: FileDiffProps) {
  const diff = useMemo((): FileDiffMetadata | undefined => {
    // The name is given apart: one with a line break in it would be read as more of the diff.
    const parsed = processFile(`--- file\n+++ file\n${hunks}`);
    return parsed && { ...parsed, name: path, type: TYPES[change] };
  }, [path, change, hunks]);
  return diff && <DiffView fileDiff={diff} options={OPTIONS} className="block text-xs" />;
}
