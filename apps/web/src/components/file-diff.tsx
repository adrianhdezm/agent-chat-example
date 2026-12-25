import { type DiffLineAnnotation, type FileDiffMetadata, type SelectedLineRange, processFile } from '@pierre/diffs';
import { FileDiff as DiffView } from '@pierre/diffs/react';
import { useMemo, useReducer } from 'react';

import type { ChangedFile } from '@cortex/protocol';

import { LineCommentForm } from '~/components/line-comment-form';
import { LineCommentNote } from '~/components/line-comment-note';
import { type DiffLines, type LineComment, describeLines, isInPlace, linesBetween } from '~/helpers/line-comment.helper';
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

/** What is under a line: a comment, or, with none, the form for one on the lines that are picked. */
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
  const { comments } = useLineComments();
  const { add } = useLineCommentsActions();
  const [picked, pick] = useReducer((_picked: DiffLines | null, next: DiffLines | null) => next, null);

  const diff = useMemo((): FileDiffMetadata | undefined => {
    // The name is given apart: one with a line break in it would be read as more of the diff.
    const parsed = processFile(`--- file\n+++ file\n${hunks}`);
    return parsed && { ...parsed, name: path, type: TYPES[change] };
  }, [path, change, hunks]);

  const options = useMemo(() => {
    const begin = (range: SelectedLineRange | null): void => {
      const { start, side = 'additions', end, endSide = side } = range ?? { start: 0, end: 0 };
      pick(range && linesBetween(hunks, { side, line: start }, { side: endSide, line: end }));
    };
    // One at a time: the form stays where it is until it is done with.
    const canPick = picked === null;
    return {
      ...OPTIONS,
      enableLineSelection: canPick,
      enableGutterUtility: canPick,
      ...(canPick ? { onGutterUtilityClick: begin, onLineSelectionEnd: begin } : {})
    };
  }, [hunks, picked]);

  const annotations = useMemo((): DiffLineAnnotation<UnderLine>[] => {
    const own = comments.filter((comment) => comment.repository === repository && comment.path === path && isInPlace(comment, hunks));
    return [
      ...own.map((comment) => ({ side: comment.end.side, lineNumber: comment.end.line, metadata: comment })),
      ...(picked === null ? [] : [{ side: picked.end.side, lineNumber: picked.end.line, metadata: null }])
    ];
  }, [comments, repository, path, hunks, picked]);

  return (
    diff && (
      <DiffView<UnderLine>
        fileDiff={diff}
        options={options}
        className="block text-xs"
        lineAnnotations={annotations}
        selectedLines={picked && { start: picked.start.line, side: picked.start.side, end: picked.end.line, endSide: picked.end.side }}
        renderAnnotation={({ metadata: comment }) => {
          if (comment) {
            return <LineCommentNote comment={comment} className="border-y bg-background p-2" />;
          }
          return (
            picked && (
              <LineCommentForm
                place={describeLines(picked)}
                onCancel={() => {
                  pick(null);
                }}
                onAdd={(text) => {
                  add({ ...picked, repository, path, text });
                  pick(null);
                }}
              />
            )
          );
        }}
      />
    )
  );
}
