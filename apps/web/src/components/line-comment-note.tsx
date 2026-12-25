import { XIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import { type LineComment, describeLines } from '~/helpers/line-comment.helper';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { useLineCommentsActions } from '~/state/line-comments/line-comments.context';

interface LineCommentNoteProps {
  readonly comment: LineComment;
  /** What goes before the text, such as where it is. */
  readonly children?: ReactNode;
  readonly className?: string;
}

/** A comment on lines of a diff that is not sent yet, with a button that takes it back. */
export function LineCommentNote({ comment, children, className }: LineCommentNoteProps) {
  const { remove } = useLineCommentsActions();
  return (
    <div className={cn('flex items-start gap-2 font-sans text-sm', className)}>
      <div className="min-w-0 flex-1">
        {children}
        <p className="wrap-anywhere whitespace-pre-wrap">{comment.text}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={t('comments.remove', { path: comment.path, place: describeLines(comment) })}
        onClick={() => {
          remove(comment.id);
        }}
      >
        <XIcon />
      </Button>
    </div>
  );
}
