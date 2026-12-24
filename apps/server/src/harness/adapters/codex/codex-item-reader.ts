import type { ThreadItem } from '@cortex/codex-agent';
import type { CommonToolName, ToolInput } from '@cortex/protocol';

import type { HarnessEvent } from '../../harness.interface.ts';
import { CHANGE_KIND } from './codex.constants.ts';
import { withoutShell } from './shell-command.ts';

interface ToolCall {
  readonly toolName: CommonToolName | (string & {});
  readonly toolInput: ToolInput;
  /** Whether it ended as a failure, once it has. */
  readonly isError: boolean;
}

/** Reads the items of one turn, a reply or a tool call each, as they start, as the reply is written, and as they are done. */
export class CodexItemReader {
  readonly #startedTools = new Set<string>();
  /** What each reply that is being written has so far, by its item's id. */
  readonly #replies = new Map<string, string>();

  started(item: ThreadItem): HarnessEvent[] {
    // A message given to the turn under way: Codex leaves the reply it was writing, which is kept as it was shown, before what follows.
    if (item.type === 'userMessage') {
      return this.unfinished();
    }
    // Codex says what a search is for only once it is done: it is shown then, rather than for good without it.
    const isUnknownSearch = item.type === 'webSearch' && item.query === '';
    return isUnknownSearch ? [] : this.#start(item);
  }

  delta(itemId: string, text: string): HarnessEvent[] {
    this.#replies.set(itemId, (this.#replies.get(itemId) ?? '') + text);
    return [{ type: 'text_delta', text }];
  }

  completed(item: ThreadItem): HarnessEvent[] {
    if (item.type === 'agentMessage') {
      this.#replies.delete(item.id);
      return item.text.trim() === '' ? [] : [{ type: 'text', text: item.text }];
    }
    const call = this.#toolCallOf(item);
    if (!call) {
      return [];
    }
    // Some items, such as file changes, come only once they are done.
    const begun = this.#start(item);
    this.#startedTools.delete(item.id);
    return [...begun, { type: 'tool_finished', toolUseId: item.id, isError: call.isError }];
  }

  /** What the replies of a turn that ended before they were done had written, kept as they were shown. */
  unfinished(): HarnessEvent[] {
    const texts = [...this.#replies.values()].filter((text) => text.trim() !== '');
    this.#replies.clear();
    return texts.map((text) => ({ type: 'text', text }));
  }

  #start(item: ThreadItem): HarnessEvent[] {
    const call = this.#toolCallOf(item);
    if (!call || this.#startedTools.has(item.id)) {
      return [];
    }
    this.#startedTools.add(item.id);
    const nativeToolName = item.type;
    return [{ type: 'tool_started', toolUseId: item.id, toolName: call.toolName, nativeToolName, toolInput: call.toolInput }];
  }

  /** The tool call an item is, under its common name; null for items that are not, such as the reply or Codex's reasoning. */
  #toolCallOf(item: ThreadItem): ToolCall | null {
    switch (item.type) {
      case 'commandExecution':
        return {
          toolName: 'bash',
          toolInput: { command: withoutShell(item.command) },
          isError: item.status === 'failed' || item.status === 'declined'
        };
      case 'fileChange': {
        const changes = item.changes.map(({ path, kind }) => ({ path, kind: CHANGE_KIND[kind.type] }));
        return { toolName: 'fileChange', toolInput: { changes }, isError: item.status === 'failed' || item.status === 'declined' };
      }
      case 'webSearch':
        return { toolName: 'webSearch', toolInput: { query: item.query }, isError: false };
      case 'mcpToolCall': {
        const toolInput =
          typeof item.arguments === 'object' && item.arguments !== null && !Array.isArray(item.arguments) ? { ...item.arguments } : {};
        return { toolName: `${item.server}: ${item.tool}`, toolInput, isError: item.status === 'failed' };
      }
      default:
        return null;
    }
  }
}
