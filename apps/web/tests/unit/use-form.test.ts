import { describe, expect, it } from 'vitest';

import { type FormState, formReducer, hasChanges, untouchedForm } from '~/hooks/use-form';

const fields = { name: 'Writer', harness: 'codex', model: '', instructions: 'Write.' };

describe('use-form', () => {
  it('has changes only while a field differs from the agent', () => {
    expect(hasChanges(fields, {})).toBe(false);
    expect(hasChanges(fields, { name: 'Writer' })).toBe(false);
    expect(hasChanges(fields, { name: 'Writer', model: 'gpt-x' })).toBe(true);
  });

  it('keeps what was typed while the rest was being saved', () => {
    // Arrange
    const submitted = { name: 'Editor', instructions: 'Edit.' };
    const saving: FormState<typeof fields> = { changes: submitted, status: 'saving', error: null };

    // Act
    const typedOn = formReducer(saving, { type: 'edited', changes: { instructions: 'Edit well.' } });

    // Assert
    expect(typedOn.status).toBe('saving');
    expect(formReducer(typedOn, { type: 'saved', changes: submitted })).toEqual({
      changes: { instructions: 'Edit well.' },
      status: 'editing',
      error: null
    });
    expect(formReducer(saving, { type: 'saved', changes: submitted })).toEqual({ changes: {}, status: 'saved', error: null });
  });

  it('forgets why it was refused once something is changed', () => {
    const refused: FormState<typeof fields> = { changes: { name: 'Claude' }, status: 'editing', error: 'Taken' };

    expect(formReducer(refused, { type: 'edited', changes: { name: 'Claud' } })).toEqual({
      changes: { name: 'Claud' },
      status: 'editing',
      error: null
    });
  });

  it('keeps the changes when they are refused, and forgets them when they are discarded', () => {
    const refused = formReducer({ changes: { name: 'Claude' }, status: 'saving', error: null }, { type: 'refused', error: 'Taken' });

    expect(refused).toEqual({ changes: { name: 'Claude' }, status: 'editing', error: 'Taken' });
    expect(formReducer(refused, { type: 'discarded' })).toBe(untouchedForm);
  });

  it('compares lists by what is in them', () => {
    const saved = { variables: [{ name: 'A' }] };

    expect(hasChanges(saved, { variables: [{ name: 'A' }] })).toBe(false);
    expect(hasChanges(saved, { variables: [{ name: 'B' }] })).toBe(true);
  });
});
