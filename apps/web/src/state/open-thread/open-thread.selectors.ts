import type { ModelId } from '@cortex/protocol';

import type { OpenThreadState, ThreadEntry, ToolUse } from '~/state/open-thread/open-thread.reducer';

/** Whether anything has been said in the thread, which fixes its agent. */
export function hasMessages({ entries }: Pick<OpenThreadState, 'entries'>): boolean {
  return entries.some(({ role }) => role === 'user' || role === 'assistant');
}

/** The model the thread is on, as its messages say: that of the last one of the user's whose turn started. None while none says. */
export function lastModel(entries: readonly ThreadEntry[]): ModelId | undefined {
  const last = entries.findLast((entry) => entry.role === 'user' && typeof entry.model === 'string');
  return last?.role === 'user' ? (last.model ?? undefined) : undefined;
}

/**
 * The model that is picked while the thread is on another, and no message has taken it to the server yet: what "Switched to" says at
 * the end of the thread, until the pick is taken back or sent. `threadModel` is the thread's own, for one whose messages name none.
 * None while nothing was said: there is nothing to switch from.
 */
export function pendingSwitch(
  { entries, chosenModel, sentModel }: Pick<OpenThreadState, 'entries' | 'chosenModel' | 'sentModel'>,
  threadModel: ModelId | undefined
): ModelId | null {
  const current = sentModel ?? lastModel(entries) ?? threadModel;
  return hasMessages({ entries }) && chosenModel !== null && chosenModel !== current ? chosenModel : null;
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
