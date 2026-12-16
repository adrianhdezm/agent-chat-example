import { CircleAlertIcon, CircleCheckIcon, CircleSlashIcon, CircleStopIcon, LoaderCircleIcon } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef } from 'react';

import { MessageText } from '~/components/message-text';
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
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '~/components/ui/trace';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useReveal } from '~/hooks/use-reveal';
import { HARNESS_NAME } from '~/lib/harness-name';
import { type TurnEnd, groupToolUses } from '~/lib/open-thread';
import { formatTurnStats } from '~/lib/turn-stats';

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

const TURN_END = {
  completed: { icon: CircleCheckIcon, title: 'Done' },
  stopped: { icon: CircleStopIcon, title: 'Stopped' },
  failed: { icon: CircleAlertIcon, title: 'Failed' },
  interrupted: { icon: CircleSlashIcon, title: 'Interrupted' }
} as const;

/** Where a turn ended, how, and what it took. */
function TurnEndLine({ turnEnd }: { readonly turnEnd: TurnEnd }) {
  const { icon: Icon, title } = TURN_END[turnEnd.outcome];
  return (
    <Trace>
      <TraceLine status={turnEnd.outcome === 'failed' ? 'error' : undefined}>
        <TraceIcon>
          <Icon />
        </TraceIcon>
        <TraceTitle>{title}</TraceTitle>
        {/* Nobody knows how long it ran, nor what it used. */}
        <TraceDescription>
          {turnEnd.outcome === 'interrupted' ? 'The server stopped during this turn' : formatTurnStats(turnEnd)}
        </TraceDescription>
      </TraceLine>
    </Trace>
  );
}

/** Whether the scroller brings a row to the top as it comes in. One that waited would take the reader away from the reply before it. */
function isAnchor(block: ReturnType<typeof groupToolUses>[number] | undefined): boolean {
  return block?.role === 'user' && block.hasWaited !== true;
}

/**
 * The rows of the open thread. The scroller brings a new question to the top. One that waited for its turn, and what the agent adds,
 * are followed here, only while the reader is at the end. A reply taller than the screen is shown from its start, where the reader
 * stays as it is written.
 */
function Messages() {
  const { threadId, entries, status } = useOpenThread();
  const { threads } = useThreadList();
  const thread = threads.find(({ id }) => id === threadId);
  // Until the list is in, nobody knows which one it is.
  const agentName = thread ? HARNESS_NAME[thread.harness] : 'Agent';
  const isWorking = status === 'working' || status === 'stopping';
  const reveal = useReveal();
  // As of this render, so before the rows it adds: whether something was already out of sight below.
  const { end: isAwayFromEnd } = useMessageScrollerScrollable();
  const lastRef = useRef<HTMLDivElement>(null);
  const isRevealingRef = useRef(false);
  // What the thread opened with is not news: the scroller finds the place to open it at.
  const openedWithRef = useRef(entries);

  const blocks = groupToolUses(entries);
  // A turn that ended well says so under its answer, not on a row of its own.
  const isInAnswer = (index: number): boolean => {
    const block = blocks[index];
    return block?.role === 'turn_ended' && block.outcome === 'completed' && blocks[index - 1]?.role === 'assistant';
  };
  const last = blocks.findLastIndex((_block, index) => !isInAnswer(index));
  const isLastAnchor = isAnchor(blocks[last]);

  const revealLast = useEffectEvent((): void => {
    const row = lastRef.current;
    if (!row || entries === openedWithRef.current || isLastAnchor || (isAwayFromEnd && !isRevealingRef.current)) {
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
  }, [entries, status]);

  return blocks.map((block, index) => {
    if (isInAnswer(index)) {
      return null;
    }
    const next = blocks[index + 1];
    return (
      // Measured as it is: the guessed height of a row out of sight makes the scroller overshoot, then jump back.
      <MessageScrollerItem
        key={index}
        ref={index === last ? lastRef : undefined}
        messageId={String(index)}
        scrollAnchor={isAnchor(block)}
        className="[content-visibility:visible]"
      >
        <Row
          block={block}
          agentName={agentName}
          isLastWorking={isWorking && index === last}
          isTurnOver={index === last ? !isWorking : next?.role === 'user' || next?.role === 'turn_ended'}
          turnEnd={next?.role === 'turn_ended' && isInAnswer(index + 1) ? next : undefined}
        />
      </MessageScrollerItem>
    );
  });
}

interface RowProps {
  readonly block: ReturnType<typeof groupToolUses>[number];
  readonly agentName: string;
  /** Whether it is the last row while the agent works. */
  readonly isLastWorking: boolean;
  readonly isTurnOver: boolean;
  /** The end of the turn, when it is shown under this row's answer. */
  readonly turnEnd: TurnEnd | undefined;
}

function Row({ block, agentName, isLastWorking, isTurnOver, turnEnd }: RowProps) {
  const isPartial = block.role === 'assistant' && block.isPartial === true;
  return (
    <>
      {block.role === 'tool_uses' && <ToolUses toolUses={block.toolUses} isRunning={isLastWorking} />}
      {block.role === 'turn_ended' && <TurnEndLine turnEnd={block} />}
      {(block.role === 'user' || block.role === 'assistant') && (
        <MessageText message={block} agentName={agentName} isTurnOver={isTurnOver} turnStats={turnEnd && formatTurnStats(turnEnd)} />
      )}
      {/* Not a row of its own: when a reply takes the place of a row, the scroller goes to an older question. */}
      {isLastWorking && block.role !== 'tool_uses' && !isPartial && <Thinking />}
    </>
  );
}

/** The messages of the open thread, and what the agent is doing. It opens on the last turn. */
export function MessageList() {
  const { entries, status } = useOpenThread();

  if (status === 'opening') {
    return (
      <div role="status" className="flex flex-1 items-center justify-center">
        <span className="sr-only">Opening the thread</span>
        {/* Late, as it is rarely needed: the messages are mostly here at once. */}
        <LoaderCircleIcon className="animate-in animate-spin text-muted-foreground delay-300 fill-mode-both fade-in" />
      </div>
    );
  }
  if (entries.length === 0) {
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
