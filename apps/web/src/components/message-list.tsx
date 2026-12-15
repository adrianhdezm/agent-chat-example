import { useEffect, useRef } from 'react';

import { ThreadMessage } from '~/components/thread-message';
import { ToolUseBlock } from '~/components/tool-use-block';
import { useConversation } from '~/contexts/conversation-context';

/** The conversation, with whether the agent is thinking or why it stopped. It scrolls to the end with every new entry. */
export function MessageList() {
  const { conversation } = useConversation();
  const { messages, isLoading, error } = conversation;
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, error]);

  return (
    <section aria-label="Conversation" className="flex-1 space-y-4 overflow-y-auto p-4">
      {messages.length === 0 && error === null && <p className="mt-8 text-center text-muted-foreground">Start a conversation</p>}
      {messages.map((message, index) =>
        message.role === 'tool_use' ? <ToolUseBlock key={index} toolUse={message} /> : <ThreadMessage key={index} message={message} />
      )}
      {isLoading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <span aria-hidden="true" className="animate-pulse">
            ●
          </span>
          Thinking...
        </p>
      )}
      {error !== null && (
        <p role="alert" className="text-sm wrap-anywhere text-destructive">
          {error}
        </p>
      )}
      <div ref={endRef} />
    </section>
  );
}
