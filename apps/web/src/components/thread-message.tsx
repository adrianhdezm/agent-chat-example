import { Markdown } from '~/components/markdown';
import { Bubble, BubbleContent } from '~/components/ui/bubble';
import { CodeBlockCopyButton } from '~/components/ui/code-block';
import { Message, MessageContent, MessageFooter } from '~/components/ui/message';
import type { SpokenMessage } from '~/lib/conversation';

interface ThreadMessageProps {
  readonly message: SpokenMessage;
  /** Whether it is the last thing the agent said in its turn: its answer, rather than a word between two steps. */
  readonly isTurnOver: boolean;
}

/**
 * What someone said: the user's words as they typed them, in a bubble on the right; the agent's as markdown, with a copy button
 * under its answer. A long message of the user's scrolls in its bubble, to leave room for the reply.
 */
export function ThreadMessage({ message, isTurnOver }: ThreadMessageProps) {
  if (message.role === 'user') {
    return (
      <Message align="end">
        <MessageContent>
          <Bubble align="end" variant="muted">
            <BubbleContent className="max-h-[40dvh] overflow-y-auto wrap-anywhere whitespace-pre-wrap">
              <span className="sr-only">You: </span>
              {message.content}
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
    );
  }

  return (
    <Message>
      <MessageContent className="gap-1">
        <span className="sr-only">Claude: </span>
        <Markdown text={message.content} />
        {isTurnOver && (
          <MessageFooter className="-ml-1.5 px-0">
            <CodeBlockCopyButton value={message.content} aria-label="Copy message" />
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
}
