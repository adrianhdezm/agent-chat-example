import type { ChatMessage as Message, ToolUseMessage } from '@agent-chat/shared';

import { Markdown } from '~/components/markdown';
import { Bubble, BubbleContent } from '~/components/ui/bubble';
import { MessageContent, Message as MessageRow } from '~/components/ui/message';

/** What someone said: the user's words in a bubble, the agent's as a document. */
export function ChatMessage({ message }: { readonly message: Exclude<Message, ToolUseMessage> }) {
  switch (message.role) {
    case 'user':
      return (
        <MessageRow align="end">
          <MessageContent>
            <Bubble align="end">
              <BubbleContent className="whitespace-pre-wrap">
                <span className="sr-only">You: </span>
                {message.content}
              </BubbleContent>
            </Bubble>
          </MessageContent>
        </MessageRow>
      );
    case 'assistant':
      return (
        <MessageRow>
          <MessageContent>
            <span className="sr-only">Claude: </span>
            <Markdown>{message.content}</Markdown>
          </MessageContent>
        </MessageRow>
      );
  }
}
