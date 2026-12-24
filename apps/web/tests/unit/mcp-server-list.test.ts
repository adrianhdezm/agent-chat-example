import { describe, expect, it } from 'vitest';

import { type McpServerListState, emptyMcpServerList, mcpServerListReducer } from '~/state/mcp-server-list/mcp-server-list.reducer';

import { mcpServerOf } from '../utils/stub-api';

const tracker = mcpServerOf(1, 'tracker');
const github = mcpServerOf(2, 'github');
const ready = mcpServerListReducer(emptyMcpServerList, { type: 'loaded', servers: [tracker, github] });

const names = ({ servers }: McpServerListState) => servers.map(({ name }) => name);

describe('mcp-server-list', () => {
  it('lists the servers by name, whether they were loaded or saved', () => {
    const added = mcpServerListReducer(ready, { type: 'saved', server: mcpServerOf(3, 'search') });

    expect(names(ready)).toEqual(['github', 'tracker']);
    expect(names(added)).toEqual(['github', 'search', 'tracker']);
  });

  it('puts a saved server in place of what it was', () => {
    const changed = mcpServerListReducer(ready, {
      type: 'saved',
      server: { ...tracker, name: 'issues', url: 'https://issues.example.com/mcp' }
    });

    expect(changed.servers.map(({ name, url }) => [name, url])).toEqual([
      ['github', github.url],
      ['issues', 'https://issues.example.com/mcp']
    ]);
  });

  it('keeps the servers when they cannot be loaded again, and says why when they never were', () => {
    expect(mcpServerListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
    expect(mcpServerListReducer(emptyMcpServerList, { type: 'failed', error: 'No' })).toMatchObject({ status: 'failed', error: 'No' });
  });

  it('drops a deleted server', () => {
    expect(names(mcpServerListReducer(ready, { type: 'deleted', serverId: tracker.id }))).toEqual(['github']);
  });
});
