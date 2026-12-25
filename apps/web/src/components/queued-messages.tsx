import { ArrowUpIcon, PencilIcon, XIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { QueuedMessage } from '@cortex/protocol';

import { Hint } from '~/components/hint';
import { MessageFiles } from '~/components/message-files';
import { Bubble, BubbleContent } from '~/components/ui/bubble';
import { Button } from '~/components/ui/button';
import { Message, MessageContent, MessageFooter } from '~/components/ui/message';
import { TooltipTrigger } from '~/components/ui/tooltip';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

interface QueueButtonProps {
  /** What it does, and its accessible name. */
  readonly name: string;
  /** What that means, or why it cannot be done now. */
  readonly description: string;
  readonly isDisabled: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}

/** One thing that can be done with a message that waits. It stays focusable when it cannot be done, to say why. */
function QueueButton({ name, description, isDisabled, onClick, children }: QueueButtonProps) {
  return (
    <Hint title={name} description={description}>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={name}
            disabled={isDisabled}
            focusableWhenDisabled
            onClick={onClick}
            // `disabled:` does not match a button that can still be focused.
            className="aria-disabled:opacity-50"
          />
        }
      >
        {children}
      </TooltipTrigger>
    </Hint>
  );
}

const OFFLINE = 'Not while the server cannot be reached.';

/**
 * A message that waits, in a bubble like the one it will be said in, with a dashed border as it is not said yet. Under it: whether
 * it only waits or goes next, and what can be done with it. Sending it now gives it to the agent in the turn under way, editing
 * takes it out of the queue and into the message box, and removing takes it out unsaid, which asks nothing: it was never said.
 */
function QueuedMessageItem({ message }: { readonly message: QueuedMessage }) {
  const { isConnected, editRequest, editedMessage } = useOpenThread();
  const { sendNow, editQueued, unqueue } = useOpenThreadActions();
  const { content, files, commandId, isNext } = message;
  // One at a time: the message box holds the one that is edited.
  const isEditing = editRequest !== null || editedMessage !== null;

  const whySendNow = (): string => {
    if (!isConnected) {
      return OFFLINE;
    }
    return isNext
      ? 'Asked for: the agent reads it with the next tool it uses, or at the start of the next turn.'
      : 'The agent reads it in this turn, once the tool it is using is done, instead of after the turn.';
  };
  const whyEdit = (): string => {
    if (!isConnected) {
      return OFFLINE;
    }
    return isEditing ? 'Send the message you are editing first, or cancel that.' : 'Takes it out of the queue and into the message box.';
  };

  return (
    <Message role="listitem" align="end">
      <MessageContent className="gap-1">
        <span className="sr-only">You, queued: </span>
        {files.length > 0 && <MessageFiles files={files} />}
        {content !== '' && (
          // The border's colour is set as the variant sets its own, which a class on the content would not replace.
          <Bubble align="end" variant="outline" className="*:data-[slot=bubble-content]:border-muted-foreground/40">
            <BubbleContent className="max-h-40 overflow-y-auto border-dashed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
              {content}
            </BubbleContent>
          </Bubble>
        )}
        <MessageFooter className="gap-0.5 px-0">
          <span className="mr-1.5 font-normal">{isNext ? 'Up next' : 'Queued'}</span>
          <QueueButton
            name="Send now"
            description={whySendNow()}
            isDisabled={!isConnected || isNext}
            onClick={() => {
              sendNow(commandId);
            }}
          >
            <ArrowUpIcon />
          </QueueButton>
          <QueueButton
            name="Edit queued message"
            description={whyEdit()}
            isDisabled={!isConnected || isEditing}
            onClick={() => {
              editQueued(commandId);
            }}
          >
            <PencilIcon />
          </QueueButton>
          <QueueButton
            name="Remove queued message"
            description={isConnected ? 'Takes it out of the queue. The agent never gets it.' : OFFLINE}
            isDisabled={!isConnected}
            onClick={() => {
              unqueue(commandId);
            }}
          >
            <XIcon />
          </QueueButton>
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}

/**
 * The messages sent to the agent while it works, which wait for its turn to end: at the end of the thread, in the order they go.
 * They are in the last row and not rows of their own: the scroller only adds rows, and these come and go.
 */
export function QueuedMessages({ className }: { readonly className?: string | undefined }) {
  const { queuedMessages } = useOpenThread();
  if (queuedMessages.length === 0) {
    return null;
  }

  return (
    <div role="list" aria-label="Queued messages" className={className}>
      {queuedMessages.map((message) => (
        <QueuedMessageItem key={message.commandId} message={message} />
      ))}
    </div>
  );
}
