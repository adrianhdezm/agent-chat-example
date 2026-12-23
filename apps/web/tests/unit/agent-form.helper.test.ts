import { describe, expect, it } from 'vitest';

import { fieldsOf, readFields } from '~/helpers/agent-form.helper';

const fields = { name: 'Writer', harness: 'codex', model: 'gpt-6.1-sol', instructions: 'Write.' } as const;
const agent = { ...fields, id: 'writer', isBuiltIn: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };

describe('agent-form.helper', () => {
  it('starts on the model of the harness, for a new agent and for one that names none', () => {
    expect(fieldsOf(undefined, 'codex', 'gpt-6.1-sol')).toEqual({ ...fields, name: '', instructions: '' });
    expect(fieldsOf({ ...agent, model: null }, 'codex', 'gpt-6.1-sol')).toEqual(fields);
    expect(fieldsOf({ ...agent, model: 'gpt-6.2-sol' }, 'codex', 'gpt-6.1-sol')).toEqual({ ...fields, model: 'gpt-6.2-sol' });
  });

  it('reads the agent, with no model before the server named one, and says what is wrong with one that is none', () => {
    expect(readFields(fieldsOf(undefined, 'codex', 'gpt-6.1-sol'))).toBe('Give the agent a name of up to 50 characters.');
    expect(readFields({ ...fields, name: ' Writer ' })).toEqual(fields);
    expect(readFields({ ...fields, model: '' })).toEqual({ ...fields, model: null });
    expect(readFields({ ...fields, model: 'gpt-5' })).toBe('Pick one of the models.');
  });
});
