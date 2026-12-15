import { LoaderCircleIcon } from 'lucide-react';

import { ThreadMessage } from '~/components/thread-message';
import { ToolUseBlock } from '~/components/tool-use-block';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '~/components/ui/message-scroller';
import { Trace, TraceIcon, TraceLine, TraceTitle } from '~/components/ui/trace';
import { useConversation } from '~/contexts/conversation-context';
import { groupToolUses } from '~/lib/conversation';

function Thinking() {
  return (
    <Trace>
      <TraceLine status="running">
        <TraceIcon>
          <LoaderCircleIcon className="animate-spin" />
        </TraceIcon>
        <TraceTitle>Thinking...</TraceTitle>
      </TraceLine>
    </Trace>
  );
}

/**
 * The conversation, and whether the agent is thinking. It opens on the last turn and follows what comes in, unless the reader
 * has scrolled away.
 */
export function MessageList() {
  const { conversation } = useConversation();
  const { messages, isLoading } = conversation;

  if (messages.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Start a conversation</EmptyTitle>
          <EmptyDescription>Ask a question, or give Claude a task to do in the workspace</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="last-anchor">
      <MessageScroller className="flex-1">
        <MessageScrollerViewport aria-label="Conversation">
          <MessageScrollerContent className="mx-auto w-full max-w-3xl gap-5 px-4 py-6">
            {groupToolUses(messages).map((block, index) => (
              <MessageScrollerItem key={index} messageId={String(index)} scrollAnchor={block.role === 'user'}>
                {block.role === 'tool_uses' ? (
                  <Trace>
                    {block.toolUses.map((toolUse, toolIndex) => (
                      <ToolUseBlock key={toolIndex} toolUse={toolUse} />
                    ))}
                  </Trace>
                ) : (
                  <ThreadMessage message={block} />
                )}
              </MessageScrollerItem>
            ))}
            {isLoading && (
              <MessageScrollerItem messageId="thinking">
                <Thinking />
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
