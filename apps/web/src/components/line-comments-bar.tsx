import { SendIcon } from 'lucide-react';
import { useRef } from 'react';

import { MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { LineCommentForm } from '~/components/line-comment-form';
import { LineCommentNote } from '~/components/line-comment-note';
import { Button } from '~/components/ui/button';
import { type CommentDraft, describeLines, isInPlace, toMessage } from '~/helpers/line-comment.helper';
import { useMissingHarness } from '~/hooks/use-missing-harness';
import { t } from '~/i18n/i18n';
import { useLineComments, useLineCommentsActions } from '~/state/line-comments/line-comments.context';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { useThreadChanges } from '~/state/thread-changes/thread-changes.context';

/** The comment being written, when the diff has its lines no more, so that its form has no place there; null otherwise. */
function useHomelessDraft(): CommentDraft | null {
  const { draft } = useLineComments();
  const { status, diffs } = useThreadChanges();
  if (draft === null || status === 'loading') {
    return null;
  }
  const file = diffs.find(({ name }) => name === draft.repository)?.files.find(({ path }) => path === draft.path);
  return file?.hunks != null && isInPlace(draft, file.hunks) ? null : draft;
}

/**
 * Under the changes of a thread, while there are comments on them: all of them, also those whose lines have changed since, and the
 * button that sends them to the agent, as one message like any other.
 */
export function LineCommentsBar({ onSent }: { readonly onSent: () => void }) {
  const { comments } = useLineComments();
  const { clear } = useLineCommentsActions();
  const { status, isConnected } = useOpenThread();
  const { sendAside } = useOpenThreadActions();
  const missing = useMissingHarness();
  const homeless = useHomelessDraft();
  const barRef = useRef<HTMLElement>(null);
  if (comments.length === 0 && homeless === null) {
    return null;
  }
  const message = toMessage(comments);
  const isTooLong = message.length > MAX_MESSAGE_LENGTH;
  const canSend = isConnected && status !== 'opening' && missing === null && !isTooLong;

  return (
    <section
      ref={barRef}
      tabIndex={-1}
      aria-label={t('comments.title')}
      className="flex max-h-2/5 shrink-0 flex-col gap-3 border-t p-3 outline-none"
    >
      <ul className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        {comments.map((comment) => (
          <li key={comment.id}>
            <LineCommentNote comment={comment}>
              <p className="text-xs wrap-anywhere text-muted-foreground">
                {comment.repository}/{comment.path}, {describeLines(comment)}
              </p>
            </LineCommentNote>
          </li>
        ))}
      </ul>
      {homeless !== null && (
        <div>
          <p className="text-xs wrap-anywhere text-muted-foreground">
            {homeless.repository}/{homeless.path}, {t('comments.changedSince', { place: describeLines(homeless) })}
          </p>
          <LineCommentForm draft={homeless} onClose={() => barRef.current?.focus()} />
        </div>
      )}
      {isTooLong && (
        <p role="alert" className="text-sm text-destructive">
          {t('comments.tooLong')}
        </p>
      )}
      {comments.length > 0 && (
        <Button
          type="button"
          size="sm"
          disabled={!canSend}
          focusableWhenDisabled
          className="shrink-0 self-end aria-disabled:opacity-50"
          onClick={() => {
            sendAside(message);
            clear();
            onSent();
          }}
        >
          <SendIcon />
          {t('comments.send', { count: comments.length })}
        </Button>
      )}
    </section>
  );
}
