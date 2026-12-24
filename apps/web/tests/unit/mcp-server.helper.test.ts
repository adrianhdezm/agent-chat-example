import { describe, expect, it } from 'vitest';

import { describeHolders } from '~/helpers/mcp-server.helper';

describe('mcp-server.helper', () => {
  it('names the agents that lose a server, and says when there are none', () => {
    const agents = [
      { name: 'Claude', mcpServerIds: ['a', 'b'] },
      { name: 'Codex', mcpServerIds: [] },
      { name: 'Writer', mcpServerIds: ['a'] }
    ];

    expect(describeHolders('a', agents)).toBe('Claude, Writer can no longer use it, from that moment on.');
    expect(describeHolders('c', agents)).toBe('No agent has it.');
  });
});
