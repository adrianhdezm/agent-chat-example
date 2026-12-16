import { describe, expect, it } from 'vitest';

import { type AgentListState, agentListReducer, emptyAgentList, isAvailable } from '~/lib/agent-list';

const agent = (name: string, isBuiltIn = false) => ({
  id: name.toLowerCase(),
  name,
  harness: 'claude' as const,
  model: null,
  instructions: '',
  isBuiltIn,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
});

const harnesses = { harnesses: [{ id: 'claude' as const, isAvailable: true }], defaultHarness: 'claude' as const };
const ready: AgentListState = { ...emptyAgentList, status: 'ready', agents: [agent('Claude', true), agent('Writer')], harnesses };

const names = ({ agents }: AgentListState) => agents.map(({ name }) => name);

describe('agent-list', () => {
  it('puts a saved agent where the server lists it, in place of what it was', () => {
    const added = agentListReducer(ready, { type: 'saved', agent: agent('Artist') });
    const renamed = agentListReducer(added, { type: 'saved', agent: { ...agent('Artist'), name: 'Zoologist' } });

    expect(names(added)).toEqual(['Claude', 'Artist', 'Writer']);
    expect(names(renamed)).toEqual(['Claude', 'Writer', 'Zoologist']);
  });

  it('keeps the agents when a request fails, and forgets why once another succeeds', () => {
    const failed = agentListReducer(ready, { type: 'failed', error: 'No' });

    expect(failed).toMatchObject({ status: 'ready', agents: ready.agents, error: 'No' });
    expect(agentListReducer(failed, { type: 'deleted', agentId: 'writer' })).toMatchObject({
      agents: [agent('Claude', true)],
      error: null
    });
  });

  it('knows an agent is available by its harness, and none before the server said', () => {
    expect(isAvailable({ harness: 'claude' }, harnesses)).toBe(true);
    expect(isAvailable({ harness: 'codex' }, harnesses)).toBe(false);
    expect(isAvailable({ harness: 'claude' }, null)).toBe(false);
  });
});
