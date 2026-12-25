import { describe, expect, it } from 'vitest';

import type { HarnessStatus } from '@cortex/protocol';

import { type AgentListState, agentListReducer, emptyAgentList } from '~/state/agent-list/agent-list.reducer';
import { defaultModelOf, describeAgent, isAvailable, shownAgents } from '~/state/agent-list/agent-list.selectors';

const agent = (name: string, isBuiltIn = false) => ({
  id: name.toLowerCase(),
  name,
  harness: 'claude' as const,
  model: null,
  effort: null,
  instructions: '',
  skillIds: [],
  mcpServerIds: [],
  isBuiltIn,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
});

const harnesses = {
  harnesses: [{ id: 'claude' as const, status: 'ready' as const, defaultModel: 'claude-opus-5-5' as const, home: '/claude' }],
  defaultHarness: 'claude' as const
};
const ready: AgentListState = { ...emptyAgentList, status: 'ready', agents: [agent('Claude', true), agent('Writer')], harnesses };

const names = ({ agents }: AgentListState) => agents.map(({ name }) => name);

describe('agent-list', () => {
  it('puts a saved agent where the server lists it, in place of what it was', () => {
    const added = agentListReducer(ready, { type: 'saved', agent: agent('Artist') });
    const renamed = agentListReducer(added, { type: 'saved', agent: { ...agent('Artist'), name: 'Zoologist' } });

    expect(names(added)).toEqual(['Claude', 'Artist', 'Writer']);
    expect(names(renamed)).toEqual(['Claude', 'Writer', 'Zoologist']);
  });

  it('counts the numbers in names, whether the agents were loaded or saved', () => {
    const agents = [agent('Claude', true), agent('Helper 1'), agent('Helper 10'), agent('Helper 2')];
    const loaded = agentListReducer(emptyAgentList, { type: 'loaded', agents, harnesses });
    const added = agentListReducer(loaded, { type: 'saved', agent: agent('Helper 3') });

    expect(names(loaded)).toEqual(['Claude', 'Helper 1', 'Helper 2', 'Helper 10']);
    expect(names(added)).toEqual(['Claude', 'Helper 1', 'Helper 2', 'Helper 3', 'Helper 10']);
  });

  it('keeps the agents when they cannot be loaded again, and says why when they never were', () => {
    expect(agentListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
    expect(agentListReducer(emptyAgentList, { type: 'failed', error: 'No' })).toMatchObject({ status: 'failed', error: 'No' });
  });

  it('drops a deleted agent', () => {
    expect(names(agentListReducer(ready, { type: 'deleted', agentId: 'writer' }))).toEqual(['Claude']);
  });

  it('knows an agent is available by its harness, and none before the server said', () => {
    expect(isAvailable({ harness: 'claude' }, harnesses)).toBe(true);
    expect(isAvailable({ harness: 'codex' }, harnesses)).toBe(false);
    expect(isAvailable({ harness: 'claude' }, null)).toBe(false);
  });

  it('shows every agent but the built-in one of a harness that needs a login', () => {
    const agents = [agent('Claude', true), agent('Writer')];
    const shownWith = (status: HarnessStatus) => {
      const [claude] = harnesses.harnesses;
      return shownAgents(agents, { ...harnesses, harnesses: claude === undefined ? [] : [{ ...claude, status }] }).map(({ name }) => name);
    };

    for (const status of ['ready', 'checking', 'unverified'] as const) {
      expect(shownWith(status)).toEqual(['Claude', 'Writer']);
    }
    expect(shownWith('not_set_up')).toEqual(['Writer']);
    expect(shownWith('refused')).toEqual(['Writer']);
    expect(shownAgents(agents, null)).toEqual(agents);
  });

  it('names the model an agent runs on and its effort: its own, or those of its harness and its model once the server said', () => {
    const fable = { harness: 'claude', model: 'claude-fable-5-2', effort: null } as const;
    const plain = { harness: 'claude', model: null, effort: null } as const;

    expect(describeAgent(fable, harnesses)).toBe('Claude, claude-fable-5-2, medium effort');
    expect(describeAgent({ ...fable, effort: 'max' }, harnesses)).toBe('Claude, claude-fable-5-2, max effort');
    expect(describeAgent({ ...fable, model: 'claude-haiku-4-5', effort: 'max' }, harnesses)).toBe('Claude, claude-haiku-4-5');
    expect(describeAgent(plain, harnesses)).toBe('Claude, claude-opus-5-5, medium effort');
    expect(describeAgent(plain, null)).toBe('Claude');
    expect(defaultModelOf('codex', harnesses)).toBeUndefined();
  });
});
