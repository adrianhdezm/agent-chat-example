import { MAX_MESSAGE_FILES, MAX_MESSAGE_LENGTH, type ModelId, type Thread, type ThreadFile, effortOn } from '@cortex/protocol';

import { type Run, type RunChange, runChange } from '~/helpers/run.helper';
import type { OpenThreadState, ThreadEntry, ToolUse } from '~/state/open-thread/open-thread.reducer';

/** Whether anything has been said in the thread, which fixes its agent. */
export function hasMessages({ entries }: Pick<OpenThreadState, 'entries'>): boolean {
  return entries.some(({ role }) => role === 'user' || role === 'assistant');
}

/** What the user has said in the thread, the oldest first. The same said again and again is there once, and a message of files alone is not. */
export function sentMessagesOf(entries: readonly ThreadEntry[]): readonly string[] {
  const said = entries.flatMap((entry) => (entry.role === 'user' && entry.content !== '' ? [entry.content] : []));
  return said.filter((content, index) => content !== said[index - 1]);
}

/** What would ask the agent again for what it did not get done, and the message whose place it takes. */
export interface Retry {
  readonly content: string;
  readonly files: readonly ThreadFile[];
  readonly messageId: string;
}

/** Whether the last turn did not get done, though nobody stopped it: it failed, was cut short, or never began. */
function isUndone({ entries, error }: Pick<OpenThreadState, 'entries' | 'error'>): boolean {
  const last = entries.at(-1);
  if (last?.role === 'turn_ended') {
    return last.outcome === 'failed' || last.outcome === 'interrupted';
  }
  // An agent that dies or cannot start ends no turn: it leaves an error, and after a reload the message nobody answered.
  return last !== undefined && (error !== null || last.role === 'user');
}

/**
 * What to send to have the agent try its last turn again: the message that started it, with those given to the agent meanwhile, as they
 * are taken out of the thread with it, and the files of all of them. None unless the thread is between turns and the last one did not
 * get done, or for more than goes with one message.
 */
export function retryOf({ entries, status, error }: Pick<OpenThreadState, 'entries' | 'status' | 'error'>): Retry | null {
  if (status !== 'idle' || !isUndone({ entries, error })) {
    return null;
  }
  const before = entries.slice(0, -1).findLastIndex(({ role }) => role === 'turn_ended');
  const undone = entries.slice(before + 1);
  // Only a message that starts a turn has the model it runs on, and a turn that never ended can be before this one.
  const started = undone.findLastIndex((entry) => entry.role === 'user' && typeof entry.model === 'string');
  const start = started === -1 ? undone.findIndex(({ role }) => role === 'user') : started;
  const first = undone[start];
  if (first?.role !== 'user' || first.id === undefined) {
    return null;
  }
  const again = undone.slice(start);
  const content = sentMessagesOf(again).join('\n\n');
  const files = again.flatMap((entry) => (entry.role === 'user' ? (entry.files ?? []) : []));
  const isTooMuch = content.length > MAX_MESSAGE_LENGTH || files.length > MAX_MESSAGE_FILES;
  return isTooMuch ? null : { content, files, messageId: first.id };
}

/** Whether a model is picked that the thread is not on: the next message then has it take the skills of its agent again. */
export function isSwitchingModel(
  { chosenModel }: { readonly chosenModel: ModelId | null },
  thread: Pick<Thread, 'model'> | undefined
): boolean {
  return chosenModel !== null && chosenModel !== thread?.model;
}

/** What the thread runs with, as its messages say: the model and effort of the last one of the user's whose turn started. None while none says. */
export function lastRun(entries: readonly ThreadEntry[]): Run | undefined {
  const last = entries.findLast((entry) => entry.role === 'user' && typeof entry.model === 'string');
  return last?.role === 'user' && last.model ? { model: last.model, effort: last.effort ?? null } : undefined;
}

/**
 * What the thread will be switched to by what is picked, while no message has taken it to the server: what "Switched to" says at the
 * end of the thread, until the picks are taken back or sent. `picked` is what the pickers show, and `thread` says what the thread runs
 * with when its messages do not. None while nothing was said: there is nothing to switch from.
 */
export function pendingSwitch(
  { entries, sentModel, sentEffort }: Pick<OpenThreadState, 'entries' | 'sentModel' | 'sentEffort'>,
  thread: Pick<Thread, 'model' | 'effort'> | undefined,
  picked: Run | null
): RunChange | null {
  if (thread === undefined || picked === null || !hasMessages({ entries })) {
    return null;
  }
  const said = lastRun(entries) ?? { model: thread.model, effort: effortOn(thread.model, thread.effort) };
  // What went with a message that waits for its turn is on its way: the thread is as good as on it.
  const model = sentModel ?? said.model;
  const current = sentModel === null && sentEffort === null ? said : { model, effort: effortOn(model, sentEffort ?? thread.effort) };
  return runChange(current, picked);
}

/** Tool calls the agent made one after the other, which the screen shows together. */
export interface ToolUseGroup {
  readonly role: 'tool_uses';
  readonly toolUses: readonly ToolUse[];
}

/** The entries in order, with each run of tool calls as one group. A new entry only adds to the end, so indexes stay put. */
export function groupToolUses(entries: readonly ThreadEntry[]): (Exclude<ThreadEntry, ToolUse> | ToolUseGroup)[] {
  return entries.reduce<(Exclude<ThreadEntry, ToolUse> | ToolUseGroup)[]>((blocks, entry) => {
    const last = blocks.at(-1);
    if (entry.role !== 'tool_use') {
      return [...blocks, entry];
    }
    if (last?.role !== 'tool_uses') {
      return [...blocks, { role: 'tool_uses', toolUses: [entry] }];
    }
    return [...blocks.slice(0, -1), { role: 'tool_uses', toolUses: [...last.toolUses, entry] }];
  }, []);
}
