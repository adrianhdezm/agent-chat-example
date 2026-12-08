import type {
  SDKAssistantMessage,
  SDKMessage,
  SDKPartialAssistantMessage,
  SDKResultMessage,
  SDKUserMessage
} from '@anthropic-ai/claude-agent-sdk';

import { toolInputSchema } from '@agent-chat/shared';

import type { AgentEvent } from '../models/agent.model.ts';

const MAX_OUTPUT_LENGTH = 10_000;

type ContentBlock = Exclude<SDKUserMessage['message']['content'], string>[number];
type ToolResultBlock = Extract<ContentBlock, { type: 'tool_result' }>;

interface Task {
  readonly toolUseId: string;
  isInBackground: boolean;
}

function outputOf({ content }: ToolResultBlock): string | null {
  const text =
    typeof content === 'string'
      ? content
      : (content ?? []).map((block) => (block.type === 'text' ? block.text : `[${block.type}]`)).join('\n');
  const output = text.replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1').trim();
  if (output === '') {
    return null;
  }
  return output.length > MAX_OUTPUT_LENGTH ? `${output.slice(0, MAX_OUTPUT_LENGTH)}\n... (shortened)` : output;
}

function readStreamEvent({ event }: SDKPartialAssistantMessage): AgentEvent[] {
  if (event.type === 'content_block_start' && event.content_block.type === 'text') {
    return [{ type: 'text_start' }];
  }
  if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
    return [{ type: 'text_delta', delta: event.delta.text }];
  }
  return [];
}

function resultError(message: SDKResultMessage): string | null {
  // Stopped on request, which the SDK reports as an error.
  if (message.terminal_reason === 'aborted_streaming' || message.terminal_reason === 'aborted_tools') {
    return null;
  }
  if (message.subtype === 'success') {
    // `success` only says the loop finished: a rejected API key ends this way, with `is_error` set.
    return message.is_error ? message.result || 'The agent failed' : null;
  }
  if (message.subtype === 'error_max_turns') {
    return 'The agent stopped after reaching its limit of steps';
  }
  return message.errors.join('\n') || 'The agent failed';
}

/** Reduces one agent's SDK messages to what a conversation shows, keeping track of its open tool calls and background commands. */
export class AgentEventReader {
  readonly #openToolUseIds = new Set<string>();
  readonly #tasks = new Map<string, Task>();

  read(message: SDKMessage): AgentEvent[] {
    switch (message.type) {
      case 'stream_event':
        return readStreamEvent(message);
      case 'assistant':
        return this.#readAssistant(message);
      case 'user':
        return this.#readToolResults(message);
      case 'system':
        return this.#readTask(message);
      case 'result':
        return this.#readResult(message);
      default:
        return [];
    }
  }

  /** The commands still running in the background, by the ids the SDK stops them with. */
  backgroundTaskIds(): string[] {
    return [...this.#tasks].filter(([, { isInBackground }]) => isInBackground).map(([taskId]) => taskId);
  }

  #readAssistant(message: SDKAssistantMessage): AgentEvent[] {
    // A failed request arrives as an assistant message too; the turn's result repeats its text as the error.
    if (message.error) {
      return [];
    }
    return message.message.content.flatMap((block): AgentEvent[] => {
      if (block.type === 'text' && block.text.trim() !== '') {
        return [{ type: 'text', text: block.text }];
      }
      if (block.type === 'tool_use') {
        this.#openToolUseIds.add(block.id);
        const toolInput = toolInputSchema.safeParse(block.input).data ?? {};
        return [{ type: 'tool_start', toolUseId: block.id, toolName: block.name, toolInput }];
      }
      return [];
    });
  }

  #readToolResults({ message }: Pick<SDKUserMessage, 'message'>): AgentEvent[] {
    if (typeof message.content === 'string') {
      return [];
    }
    return message.content.flatMap((block): AgentEvent[] => {
      // A background command answers at once, only to say it started: its end comes as a task notification.
      if (block.type !== 'tool_result' || this.#isInBackground(block.tool_use_id)) {
        return [];
      }
      this.#openToolUseIds.delete(block.tool_use_id);
      return [{ type: 'tool_end', toolUseId: block.tool_use_id, status: block.is_error ? 'failed' : 'done', output: outputOf(block) }];
    });
  }

  #readTask(message: Extract<SDKMessage, { type: 'system' }>): AgentEvent[] {
    if (message.subtype === 'task_started' && message.tool_use_id !== undefined) {
      this.#tasks.set(message.task_id, { toolUseId: message.tool_use_id, isInBackground: message.is_backgrounded ?? false });
    } else if (message.subtype === 'task_updated') {
      const task = this.#tasks.get(message.task_id);
      if (task && message.patch.is_backgrounded !== undefined) {
        task.isInBackground = message.patch.is_backgrounded;
      }
    } else if (message.subtype === 'task_notification') {
      return this.#endTask(message.task_id, message.status);
    }
    return [];
  }

  #endTask(taskId: string, status: 'completed' | 'failed' | 'stopped'): AgentEvent[] {
    const task = this.#tasks.get(taskId);
    this.#tasks.delete(taskId);
    // A foreground command ends with its tool result, which also has the output.
    if (!task?.isInBackground) {
      return [];
    }
    this.#openToolUseIds.delete(task.toolUseId);
    return [{ type: 'tool_end', toolUseId: task.toolUseId, status: status === 'completed' ? 'done' : status, output: null }];
  }

  #readResult(message: SDKResultMessage): AgentEvent[] {
    // Nothing in the foreground outlives its turn, so a call left without a result was cut off.
    const cutOff = [...this.#openToolUseIds].filter((toolUseId) => !this.#isInBackground(toolUseId));
    for (const toolUseId of cutOff) {
      this.#openToolUseIds.delete(toolUseId);
    }
    return [
      ...cutOff.map((toolUseId): AgentEvent => ({ type: 'tool_end', toolUseId, status: 'stopped', output: null })),
      { type: 'turn_end', sessionId: message.session_id, error: resultError(message) }
    ];
  }

  #isInBackground(toolUseId: string): boolean {
    return [...this.#tasks.values()].some((task) => task.toolUseId === toolUseId && task.isInBackground);
  }
}
