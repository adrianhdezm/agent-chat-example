import { SendIcon } from 'lucide-react';

import { MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { LineCommentNote } from '~/components/line-comment-note';
import { Button } from '~/components/ui/button';
import { describeLines, toMessage } from '~/helpers/line-comment.helper';
import { useMissingHarness } from '~/hooks/use-missing-harness';
import { useLineComments, useLineCommentsActions } from '~/state/line-comments/line-comments.context';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

/**
 * Under the changes of a thread, while there are comments on them: all of them, also those whose lines have changed since, and the
 * button that sends them to the agent, as one message like any other.
 */
export function LineCommentsBar({ onSent }: { readonly onSent: () => void }) {
  const { comments } = useLineComments();
  const { clear } = useLineCommentsActions();
  const { status, isConnected } = useOpenThread();
  const { send } = useOpenThreadActions();
  const missing = useMissingHarness();
  if (comments.length === 0) {
    return null;
  }
  const message = toMessage(comments);
  const isTooLong = message.length > MAX_MESSAGE_LENGTH;
  const canSend = isConnected && status !== 'opening' && missing === null && !isTooLong;

  return (
    <section aria-label="Comments" className="flex max-h-2/5 shrink-0 flex-col gap-3 border-t p-3">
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
      {isTooLong && (
        <p role="alert" className="text-sm text-destructive">
          Too long to send as one message. Remove a comment or two.
        </p>
      )}
      <Button
        type="button"
        size="sm"
        disabled={!canSend}
        focusableWhenDisabled
        className="shrink-0 self-end aria-disabled:opacity-50"
        onClick={() => {
          send(message);
          clear();
          onSent();
        }}
      >
        <SendIcon />
        {comments.length === 1 ? 'Send comment' : `Send ${String(comments.length)} comments`}
      </Button>
    </section>
  );
}
