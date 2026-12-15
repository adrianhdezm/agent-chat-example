import { CircleStopIcon, LoaderCircleIcon } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef } from 'react';

import { ThreadMessage } from '~/components/thread-message';
import { ToolUses } from '~/components/tool-uses';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScrollerScrollable
} from '~/components/ui/message-scroller';
import { Trace, TraceIcon, TraceLine, TraceTitle } from '~/components/ui/trace';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useReveal } from '~/hooks/use-reveal';
import { groupToolUses } from '~/lib/open-thread';

function Thinking() {
  return (
    <Trace className="mt-6">
      <TraceLine status="running">
        <TraceIcon>
          <LoaderCircleIcon className="animate-spin" />
        </TraceIcon>
        <TraceTitle>Thinking...</TraceTitle>
      </TraceLine>
    </Trace>
  );
}

function Stopped() {
  return (
    <Trace>
      <TraceLine>
        <TraceIcon>
          <CircleStopIcon />
        </TraceIcon>
        <TraceTitle>Stopped</TraceTitle>
      </TraceLine>
    </Trace>
  );
}

/**
 * The rows of the open thread. The scroller brings a new question to the top. What the agent adds after it is followed here, only
 * while the reader is at the end, and a reply taller than the screen is shown from its start: replies arrive whole.
 */
function Messages() {
  const { messages, status } = useOpenThread();
  const isWorking = status === 'working' || status === 'stopping';
  const reveal = useReveal();
  // As of this render, so before the rows it adds: whether something was already out of sight below.
  const { end: isAwayFromEnd } = useMessageScrollerScrollable();
  const lastRef = useRef<HTMLDivElement>(null);
  const isRevealingRef = useRef(false);
  // What the thread opened with is not news: the scroller finds the place to open it at.
  const openedWithRef = useRef(messages);

  const blocks = groupToolUses(messages);
  const last = blocks.length - 1;
  const lastRole = blocks.at(-1)?.role;

  const revealLast = useEffectEvent((): void => {
    const row = lastRef.current;
    if (!row || messages === openedWithRef.current || lastRole === 'user' || (isAwayFromEnd && !isRevealingRef.current)) {
      return;
    }
    if (reveal(row, 'smooth')) {
      // Rows that come in during the scroll are followed too, though the end is out of sight until it stops.
      isRevealingRef.current = true;
      const stop = (): void => {
        isRevealingRef.current = false;
      };
      row.closest('[data-slot=message-scroller-viewport]')?.addEventListener('scrollend', stop, { once: true });
    }
  });
  useLayoutEffect(() => {
    revealLast();
  }, [messages, status]);

  return blocks.map((block, index) => {
    const isLastWorking = isWorking && index === last;
    const next = blocks[index + 1]?.role;
    const isTurnOver = index === last ? !isWorking : next === 'user' || next === 'stopped';
    return (
      // Measured as it is: the guessed height of a row out of sight makes the scroller overshoot, then jump back.
      <MessageScrollerItem
        key={index}
        ref={index === last ? lastRef : undefined}
        messageId={String(index)}
        scrollAnchor={block.role === 'user'}
        className="[content-visibility:visible]"
      >
        {block.role === 'tool_uses' && <ToolUses toolUses={block.toolUses} isRunning={isLastWorking} />}
        {block.role === 'stopped' && <Stopped />}
        {(block.role === 'user' || block.role === 'assistant') && <ThreadMessage message={block} isTurnOver={isTurnOver} />}
        {/* Not a row of its own: when a reply takes the place of a row, the scroller goes to an older question. */}
        {isLastWorking && block.role !== 'tool_uses' && <Thinking />}
      </MessageScrollerItem>
    );
  });
}

/** The messages of the open thread, and what the agent is doing. It opens on the last turn. */
export function MessageList() {
  const { messages, status } = useOpenThread();

  if (status === 'opening') {
    return (
      <div role="status" className="flex flex-1 items-center justify-center">
        <span className="sr-only">Opening the thread</span>
        {/* Late, as it is rarely needed: the messages are mostly here at once. */}
        <LoaderCircleIcon className="animate-in animate-spin text-muted-foreground delay-300 fill-mode-both fade-in" />
      </div>
    );
  }
  if (messages.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Ask the Agent a question...</EmptyTitle>
          <EmptyDescription>Or give it a task to do in the workspace</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <MessageScrollerProvider defaultScrollPosition="last-anchor" scrollPreviousItemPeek={0}>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport aria-label="Messages">
          {/* As much space between the rows as above them, so that nothing of the row before shows over one at the top. */}
          <MessageScrollerContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-6">
            <Messages />
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
