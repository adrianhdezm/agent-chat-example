import { describe, expect, it } from 'vitest';

import { fieldsOf, readFields } from '~/helpers/agent-form.helper';

const fields = { name: 'Writer', harness: 'codex', model: '', instructions: 'Write.' } as const;

describe('agent-form.helper', () => {
  it('reads the agent, with no model for the default, and says what is wrong with one that is none', () => {
    expect(readFields(fieldsOf(undefined, 'codex'))).toBe('Give the agent a name of up to 50 characters.');
    expect(readFields({ ...fields, name: ' Writer ', model: ' ' })).toEqual({ ...fields, model: null });
    expect(readFields({ ...fields, model: 'two words' })).toBe('Write the model as its maker names it, without spaces.');
  });
});
