import { describe, expect, it } from 'vitest';

import { type AgentFormState, agentFormReducer, fieldsOf, hasChanges, readFields, untouchedForm } from '~/lib/agent-form';

const fields = { name: 'Writer', harness: 'codex', model: '', instructions: 'Write.' } as const;

describe('agent-form', () => {
  it('has changes only while a field differs from the agent', () => {
    expect(hasChanges(fields, {})).toBe(false);
    expect(hasChanges(fields, { name: 'Writer' })).toBe(false);
    expect(hasChanges(fields, { name: 'Writer', model: 'gpt-x' })).toBe(true);
  });

  it('keeps what was typed while the rest was being saved', () => {
    // Arrange
    const submitted = { name: 'Editor', instructions: 'Edit.' };
    const saving: AgentFormState = { changes: submitted, status: 'saving', error: null };

    // Act
    const typedOn = agentFormReducer(saving, { type: 'edited', changes: { instructions: 'Edit well.' } });

    // Assert
    expect(typedOn.status).toBe('saving');
    expect(agentFormReducer(typedOn, { type: 'saved', changes: submitted })).toEqual({
      changes: { instructions: 'Edit well.' },
      status: 'editing',
      error: null
    });
    expect(agentFormReducer(saving, { type: 'saved', changes: submitted })).toEqual({ changes: {}, status: 'saved', error: null });
  });

  it('forgets why the agent was refused once something is changed', () => {
    const refused: AgentFormState = { changes: { name: 'Claude' }, status: 'editing', error: 'Taken' };

    expect(agentFormReducer(refused, { type: 'edited', changes: { name: 'Claud' } })).toEqual({
      changes: { name: 'Claud' },
      status: 'editing',
      error: null
    });
  });

  it('keeps the changes when they are refused, and forgets them when they are discarded', () => {
    const refused = agentFormReducer({ changes: { name: 'Claude' }, status: 'saving', error: null }, { type: 'refused', error: 'Taken' });

    expect(refused).toEqual({ changes: { name: 'Claude' }, status: 'editing', error: 'Taken' });
    expect(agentFormReducer(refused, { type: 'discarded' })).toBe(untouchedForm);
  });

  it('reads the agent, with no model for the default, and says what is wrong with one that is none', () => {
    expect(readFields(fieldsOf(undefined, 'codex'))).toBe('Give the agent a name of up to 50 characters.');
    expect(readFields({ ...fields, name: ' Writer ', model: ' ' })).toEqual({ ...fields, model: null });
    expect(readFields({ ...fields, model: 'two words' })).toBe('Write the model as its maker names it, without spaces.');
  });
});
