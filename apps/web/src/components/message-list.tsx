import { ConversationMessage } from '~/components/conversation-message';
import { ToolUseTrace } from '~/components/tool-use-trace';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '~/components/ui/message-scroller';
import { useOpenConversation } from '~/contexts/open-conversation-context';
import { hasRunningTool } from '~/lib/conversation-view';
import { type MessageGroup, groupMessages } from '~/lib/message-groups';

function ConversationItem({ group }: { readonly group: MessageGroup }) {
  const first = 'role' in group ? group : group[0];
  return (
    <MessageScrollerItem messageId={first?.id} scrollAnchor={first?.role === 'user'}>
      {'role' in group ? <ConversationMessage message={group} /> : <ToolUseTrace messages={group} />}
    </MessageScrollerItem>
  );
}

/**
 * The conversation, with what the agent is doing now or why it stopped. It follows new messages while the end is in view,
 * and stays put once the reader scrolls up.
 */
export function MessageList() {
  const { view } = useOpenConversation();
  const { messages, isLoading, isRunning, writingId, error } = view;

  if (isLoading) {
    return <p className="flex-1 p-8 text-center text-muted-foreground">Loading...</p>;
  }

  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <MessageScroller className="flex-1">
        <MessageScrollerViewport aria-label="Conversation">
          <MessageScrollerContent className="mx-auto w-full max-w-3xl gap-4 px-4 py-6">
            {messages.length === 0 && error === null && <p className="mt-8 text-center text-muted-foreground">Start a conversation</p>}
            {groupMessages(messages).map((group) => (
              <ConversationItem key={'role' in group ? group.id : group[0]?.id} group={group} />
            ))}
            {isRunning && writingId === null && !hasRunningTool(view) && (
              <MessageScrollerItem messageId="running">
                <p className="w-fit shimmer text-sm text-muted-foreground motion-reduce:shimmer-none">Thinking...</p>
              </MessageScrollerItem>
            )}
            {error !== null && (
              <MessageScrollerItem messageId="error">
                <p
                  role="alert"
                  className="rounded-lg border border-destructive px-4 py-2 text-sm wrap-anywhere whitespace-pre-wrap text-destructive"
                >
                  {error}
                </p>
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
