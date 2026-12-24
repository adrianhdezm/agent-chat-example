import { describe, expect, it } from 'vitest';

import { fieldsOf, readNewToken, readTokenChanges } from '~/helpers/access-token-form.helper';

import { accessTokenOf } from '../utils/stub-api';

describe('access-token-form.helper', () => {
  it('starts from the name of the token, and from no value', () => {
    expect(fieldsOf(accessTokenOf(1, 'github'))).toEqual({ name: 'github', value: '' });
    expect(fieldsOf(undefined)).toEqual({ name: '', value: '' });
  });

  it('reads a token as it is pasted, and leaves the saved value alone when none was typed', () => {
    expect(readNewToken({ name: ' github ', value: ' abc\n' })).toEqual({ name: 'github', value: 'abc' });
    expect(readTokenChanges({ name: 'github', value: ' abc\n' })).toEqual({ name: 'github', value: 'abc' });
    expect(readTokenChanges({ name: 'github', value: ' ' })).toEqual({ name: 'github' });
  });

  it.each([
    ['a name that is none', { name: 'Git Hub', value: 'abc' }, /^Name the token/],
    ['more than a token', { name: 'github', value: 'Bearer abc' }, /^Paste the token alone/]
  ])('says why %s cannot be saved', (_case, fields, message) => {
    expect(readNewToken(fields)).toEqual(expect.stringMatching(message));
    expect(readTokenChanges(fields)).toEqual(expect.stringMatching(message));
  });

  it('asks a new token for a value', () => {
    expect(readNewToken({ name: 'github', value: '' })).toEqual(expect.stringMatching(/^Paste the token alone/));
  });
});
