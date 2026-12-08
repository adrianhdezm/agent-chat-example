import type { ConversationMessage, ToolUseMessage } from '@agent-chat/shared';

export type MessageGroup = Exclude<ConversationMessage, ToolUseMessage> | readonly ToolUseMessage[];

/** Joins the tool calls that follow each other, so a run of them reads as one list between the agent's words. */
export function groupMessages(messages: readonly ConversationMessage[]): MessageGroup[] {
  const groups: (Exclude<ConversationMessage, ToolUseMessage> | ToolUseMessage[])[] = [];
  for (const message of messages) {
    const last = groups.at(-1);
    if (message.role !== 'tool_use') {
      groups.push(message);
    } else if (Array.isArray(last)) {
      last.push(message);
    } else {
      groups.push([message]);
    }
  }
  return groups;
}
