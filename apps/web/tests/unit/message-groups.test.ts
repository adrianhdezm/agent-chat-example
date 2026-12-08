import { describe, expect, it } from 'vitest';

import type { ConversationMessage } from '@agent-chat/shared';

import { groupMessages } from '~/lib/message-groups';

const base = { conversationId: 'a', timestamp: '2026-01-01T00:00:00Z' };
const text = (id: string): ConversationMessage => ({ ...base, id, role: 'assistant', content: id });
const tool = (id: string): ConversationMessage => ({
  ...base,
  id,
  role: 'tool_use',
  toolName: 'Bash',
  toolInput: {},
  status: 'done',
  output: null
});

describe('message-groups', () => {
  it('joins tool calls that follow each other and keeps the words between them apart', () => {
    const groups = groupMessages([text('1'), tool('2'), tool('3'), text('4'), tool('5')]);

    expect(groups).toEqual([text('1'), [tool('2'), tool('3')], text('4'), [tool('5')]]);
  });
});
