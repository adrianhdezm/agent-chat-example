import { Markdown } from '~/components/markdown';
import { Bubble, BubbleContent } from '~/components/ui/bubble';
import { CodeBlockCopyButton } from '~/components/ui/code-block';
import { Message, MessageContent, MessageFooter } from '~/components/ui/message';
import type { SpokenMessage } from '~/lib/conversation';

/** What someone said: the user's words as they typed them, in a bubble on the right; the agent's as markdown, with a copy button. */
export function ThreadMessage({ message }: { readonly message: SpokenMessage }) {
  if (message.role === 'user') {
    return (
      <Message align="end">
        <MessageContent>
          <Bubble align="end" variant="muted">
            <BubbleContent className="wrap-anywhere whitespace-pre-wrap">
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
        <MessageFooter className="-ml-1.5 px-0 opacity-0 transition-opacity group-hover/message:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          <CodeBlockCopyButton value={message.content} aria-label="Copy message" />
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}
