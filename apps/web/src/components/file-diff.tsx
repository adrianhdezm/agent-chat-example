import { type DiffLineAnnotation, type FileDiffMetadata, type SelectedLineRange, processFile } from '@pierre/diffs';
import { FileDiff as DiffView } from '@pierre/diffs/react';
import { useMemo, useRef } from 'react';

import type { ChangedFile } from '@cortex/protocol';

import { LineCommentForm } from '~/components/line-comment-form';
import { LineCommentNote } from '~/components/line-comment-note';
import { type LineComment, isInPlace, linesBetween } from '~/helpers/line-comment.helper';
import { useLineComments, useLineCommentsActions } from '~/state/line-comments/line-comments.context';

const OPTIONS = {
  theme: { light: 'github-light', dark: 'github-dark' },
  themeType: 'system',
  diffStyle: 'unified',
  overflow: 'wrap',
  hunkSeparators: 'simple',
  disableFileHeader: true
} as const;

const TYPES = { added: 'new', modified: 'change', renamed: 'rename-changed', deleted: 'deleted' } as const;

/** What is under a line: a comment, or, with none, the form of the one being written. */
type UnderLine = LineComment | null;

interface FileDiffProps {
  readonly repository: string;
  readonly file: Pick<ChangedFile, 'path' | 'change'>;
  readonly hunks: string;
}

/**
 * The lines of a file that changed, with their numbers and the colours of its language, and the comments on them. The button beside the
 * line the pointer is on, or its number, begins a comment, and dragging takes more lines. Imported only once one is shown, as it is big.
 */
export default function FileDiff({ repository, file: { path, change }, hunks }: FileDiffProps) {
  const { comments, draft } = useLineComments();
  const { pickLines } = useLineCommentsActions();
  const diffRef = useRef<HTMLDivElement>(null);

  const diff = useMemo((): FileDiffMetadata | undefined => {
    // The name is given apart: one with a line break in it would be read as more of the diff.
    const parsed = processFile(`--- file\n+++ file\n${hunks}`);
    return parsed && { ...parsed, name: path, type: TYPES[change] };
  }, [path, change, hunks]);

  const options = useMemo(() => {
    const begin = (range: SelectedLineRange | null): void => {
      const { start, side = 'additions', end, endSide = side } = range ?? { start: 0, end: 0 };
      const lines = range && linesBetween(hunks, { side, line: start }, { side: endSide, line: end });
      if (lines) {
        pickLines({ ...lines, repository, path });
      }
    };
    return { ...OPTIONS, enableLineSelection: true, enableGutterUtility: true, onGutterUtilityClick: begin, onLineSelectionEnd: begin };
  }, [hunks, repository, path, pickLines]);

  const isHere = draft !== null && draft.repository === repository && draft.path === path;
  // The same while its text is written, which changes nothing in the diff.
  const start = isHere ? draft.start : null;
  const end = isHere ? draft.end : null;
  const isShown = useMemo(() => isHere && isInPlace(draft, hunks), [isHere, draft, hunks]);

  const annotations = useMemo((): DiffLineAnnotation<UnderLine>[] => {
    const own = comments.filter((comment) => comment.repository === repository && comment.path === path && isInPlace(comment, hunks));
    return [
      // First, as the diff tells them apart by their place: comments that come and go would have it be another one.
      ...(isShown && end ? [{ side: end.side, lineNumber: end.line, metadata: null }] : []),
      ...own.map((comment) => ({ side: comment.end.side, lineNumber: comment.end.line, metadata: comment }))
    ];
  }, [comments, repository, path, hunks, isShown, end]);

  const selected = useMemo(
    () => (isShown && start && end ? { start: start.line, side: start.side, end: end.line, endSide: end.side } : null),
    [isShown, start, end]
  );

  return (
    diff && (
      <div ref={diffRef} tabIndex={-1} className="outline-none">
        <DiffView<UnderLine>
          fileDiff={diff}
          options={options}
          className="block text-xs"
          lineAnnotations={annotations}
          selectedLines={selected}
          renderAnnotation={({ metadata: comment }) =>
            comment ? (
              <LineCommentNote comment={comment} className="border-y bg-background p-2" />
            ) : (
              draft && <LineCommentForm draft={draft} onClose={() => diffRef.current?.focus({ preventScroll: true })} />
            )
          }
        />
      </div>
    )
  );
}
