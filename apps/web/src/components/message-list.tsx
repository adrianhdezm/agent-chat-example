import { CircleAlertIcon, CircleCheckIcon, CircleSlashIcon, CircleStopIcon, LoaderCircleIcon } from 'lucide-react';
import { useReducer } from 'react';

import { MessageText } from '~/components/message-text';
import { ModelSwitch } from '~/components/model-switch';
import { QueuedMessages } from '~/components/queued-messages';
import { SkillsUpdate } from '~/components/skills-update';
import { ToolUses } from '~/components/tool-uses';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '~/components/ui/message-scroller';
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '~/components/ui/trace';
import type { RunChange } from '~/helpers/run.helper';
import { formatTurnStats } from '~/helpers/turn.helper';
import { usePickedRun } from '~/hooks/use-picked-run';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { type OpenThreadState, type TurnEnd } from '~/state/open-thread/open-thread.reducer';
import { groupToolUses, pendingSwitch } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

function isAtWork(status: OpenThreadState['status']): boolean {
  return status === 'working' || status === 'stopping';
}

/** What the agent does while it says nothing: it thinks, or is held up. */
function Thinking() {
  const { trouble } = useOpenThread();
  return (
    <Trace className="mt-6">
      <TraceLine status="running">
        <TraceIcon>
          <LoaderCircleIcon className="animate-spin" />
        </TraceIcon>
        {/* All of it: why is at the end. */}
        <TraceTitle className={trouble === null ? undefined : 'overflow-visible wrap-anywhere whitespace-normal'}>
          {trouble ?? 'Thinking...'}
        </TraceTitle>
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

/** The rows of the open thread. */
function Messages() {
  const openThread = useOpenThread();
  const { threadId, entries, status } = openThread;
  const { threads } = useThreadList();
  const thread = threads.find(({ id }) => id === threadId);
  const pending = pendingSwitch(openThread, thread, usePickedRun());
  // Until the list is in, nobody knows which one it is.
  const agentName = thread?.agent.name ?? 'Agent';
  const isWorking = isAtWork(status);

  const blocks = groupToolUses(entries);
  // A turn that ended well says so under its answer, not on a row of its own.
  const isInAnswer = (index: number): boolean => {
    const block = blocks[index];
    return block?.role === 'turn_ended' && block.outcome === 'completed' && blocks[index - 1]?.role === 'assistant';
  };
  const last = blocks.findLastIndex((_block, index) => !isInAnswer(index));

  return blocks.map((block, index) => {
    if (isInAnswer(index)) {
      return null;
    }
    const next = blocks[index + 1];
    return (
      // Measured as it is: the guessed height of a row out of sight makes the scroller overshoot, then jump back.
      <MessageScrollerItem key={index} messageId={String(index)} scrollAnchor={isAnchor(block)} className="[content-visibility:visible]">
        <Row
          block={block}
          agentName={agentName}
          isLast={index === last}
          isLastWorking={isWorking && index === last}
          pending={index === last ? pending : null}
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
  /** Whether it is the last row, which has what comes and goes at the end of the thread. */
  readonly isLast: boolean;
  /** Whether it is the last row while the agent works. */
  readonly isLastWorking: boolean;
  /** On the last row, what the thread is switched to by what is picked, which waits for the next message. */
  readonly pending: RunChange | null;
  readonly isTurnOver: boolean;
  /** The end of the turn, when it is shown under this row's answer. */
  readonly turnEnd: TurnEnd | undefined;
}

function Row({ block, agentName, isLast, isLastWorking, pending, isTurnOver, turnEnd }: RowProps) {
  const { trouble } = useOpenThread();
  const { undoSwitch } = useOpenThreadActions();
  // Tools show that they run, and a reply that it is written, though not when the agent is held up.
  const showsWork = block.role === 'tool_uses' || (block.role === 'assistant' && block.isPartial === true);
  return (
    <>
      {/* In the row of its message, which the scroller brings to the top with it. */}
      {block.role === 'user' && block.switched !== undefined && <ModelSwitch change={block.switched} className="mb-6" />}
      {block.role === 'tool_uses' && <ToolUses toolUses={block.toolUses} isRunning={isLastWorking} />}
      {block.role === 'turn_ended' && <TurnEndLine turnEnd={block} />}
      {(block.role === 'user' || block.role === 'assistant') && (
        <MessageText message={block} agentName={agentName} isTurnOver={isTurnOver} turnStats={turnEnd && formatTurnStats(turnEnd)} />
      )}
      {/* Not a row of its own: when a reply takes the place of a row, the scroller goes to an older question. */}
      {isLastWorking && (!showsWork || trouble !== null) && <Thinking />}
      {/* Not a row of its own either: it comes and goes with the pick. */}
      {pending !== null && <ModelSwitch change={pending} onUndo={undoSwitch} className="mt-6" />}
      {/* Nor are these: the word that the skills changed goes once the thread takes them, and a message that waits as its turn starts. */}
      {isLast && (
        <>
          <SkillsUpdate />
          <QueuedMessages className="mt-6 flex flex-col gap-3" />
        </>
      )}
    </>
  );
}

/**
 * The messages, in a scroller that brings a new question to the top. A reply is followed to its end as it is written, until the reader
 * scrolls up, and again once they are back at the end.
 */
function ScrolledMessages() {
  const { status } = useOpenThread();
  // As it was when the thread was opened: one the agent works in opens at its end, another on its last question.
  const [position] = useReducer(
    (opened: 'end' | 'last-anchor') => opened,
    status,
    (opened) => (isAtWork(opened) ? 'end' : 'last-anchor')
  );
  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition={position} scrollPreviousItemPeek={0}>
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

/** The messages of the open thread, and what the agent is doing. */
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

  return <ScrolledMessages />;
}
