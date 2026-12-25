import { PencilIcon, RotateCcwIcon } from 'lucide-react';
import type { Ref } from 'react';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { Hint } from '~/components/hint';
import { Button } from '~/components/ui/button';
import { CodeBlockCopyButton } from '~/components/ui/code-block';
import { MessageFooter } from '~/components/ui/message';
import { TooltipTrigger } from '~/components/ui/tooltip';
import { formatSentAt } from '~/helpers/message.helper';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

interface UserMessageActionsProps {
  readonly messageId: string;
  readonly content: string;
  readonly createdAt: string | undefined;
  /** The button that edits, for the focus to come back to. */
  readonly editRef: Ref<HTMLButtonElement>;
  readonly onEdit: () => void;
}

/** `disabled:` does not match a button that can still be focused, and one that cannot would not say why. */
const BUTTON_CLASS = 'aria-disabled:opacity-50';

/**
 * Under a message of the user's, while the pointer or the focus is on it, and always on a touch screen: when it was said, and what
 * can be done with it. Rewinding takes it and what followed out of the thread, once that is confirmed; editing sends it again in
 * another wording; copying takes its text. The first two only between turns, as the server refuses them while the agent works.
 */
export function UserMessageActions({ messageId, content, createdAt, editRef, onEdit }: UserMessageActionsProps) {
  const { status, isConnected } = useOpenThread();
  const { rewind } = useOpenThreadActions();
  const canChange = isConnected && status === 'idle';
  const whyNot = isConnected ? 'Not while the agent works: stop it, or wait for it.' : 'Not while the server cannot be reached.';

  return (
    // In the space between two rows, which it takes none of: it is as high as that is.
    <MessageFooter className="absolute top-full right-0 h-6 gap-0.5 px-0 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100">
      {createdAt !== undefined && (
        <time dateTime={createdAt} title={new Date(createdAt).toLocaleString('en')} className="mr-1.5 font-normal tabular-nums">
          {formatSentAt(createdAt, new Date())}
        </time>
      )}
      <Hint title="Rewind to here" description={canChange ? 'Takes this message and everything after it out of the thread.' : whyNot}>
        <ConfirmDestructive
          trigger={
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Rewind to here"
                  disabled={!canChange}
                  focusableWhenDisabled
                  className={BUTTON_CLASS}
                />
              }
            />
          }
          title="Rewind to here?"
          description="This message and everything after it leave the thread, and the agent goes on from what was said before. The files it changed since stay as they are."
          action="Rewind"
          onConfirm={() => {
            rewind(messageId);
          }}
        >
          <RotateCcwIcon />
        </ConfirmDestructive>
      </Hint>
      <Hint title="Edit" description={canChange ? 'Saving sends this as your latest message and restarts from here.' : whyNot}>
        <TooltipTrigger
          render={
            <Button
              ref={editRef}
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Edit message"
              disabled={!canChange}
              focusableWhenDisabled
              onClick={onEdit}
              className={BUTTON_CLASS}
            />
          }
        >
          <PencilIcon />
        </TooltipTrigger>
      </Hint>
      {content !== '' && (
        <Hint title="Copy">
          <TooltipTrigger render={<CodeBlockCopyButton value={content} aria-label="Copy message" />} />
        </Hint>
      )}
    </MessageFooter>
  );
}
