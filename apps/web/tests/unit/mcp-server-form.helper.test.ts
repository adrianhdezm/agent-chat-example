import { describe, expect, it } from 'vitest';

import { changesOf, fieldsOf, isMoved, readFields } from '~/helpers/mcp-server-form.helper';

import { mcpServerOf } from '../utils/stub-api';

const github = { ...mcpServerOf(1, 'github'), hasToken: true };
const fields = fieldsOf(github);

describe('mcp-server-form.helper', () => {
  it('starts from the server, or from nothing for a new one, and from no token', () => {
    expect(fields).toEqual({ name: 'github', url: github.url, token: '', isTokenRemoved: false });
    expect(fieldsOf(undefined)).toEqual({ name: '', url: '', token: '', isTokenRemoved: false });
  });

  it('reads a server from the form, without the space around what was typed, and none for a blank token', () => {
    expect(readFields({ ...fields, name: ' github ', token: ' abc\n' })).toEqual({ name: 'github', url: github.url, token: 'abc' });
    expect(readFields({ ...fields, token: ' ' })).toEqual({ name: 'github', url: github.url, token: null });
  });

  it.each([
    ['a name that is none', { name: 'Git Hub' }, /^Name the server in lowercase letters/],
    ['an address that is none', { url: 'github' }, /^Give the whole address/],
    ['an address without encryption', { url: 'http://github.example.com/mcp' }, /^Give the whole address/],
    ['more than a token', { token: 'Bearer abc' }, /^Paste the token alone/]
  ])('says why a server with %s cannot be saved', (_case, changes, message) => {
    expect(readFields({ ...fields, ...changes })).toEqual(expect.stringMatching(message));
  });

  it.each([
    ['leaves the saved token alone when none was typed', null, false, {}],
    ['deletes it when that was asked for', null, true, { token: null }],
    ['replaces it with one that was typed', 'abc', false, { token: 'abc' }]
  ])('%s', (_case, token, isTokenRemoved, expected) => {
    const server = { name: 'github', url: github.url };

    expect(changesOf({ ...server, token }, { ...fields, isTokenRemoved })).toEqual({ ...server, ...expected });
  });

  it.each([
    ['the same address', github.url, false],
    ['the same address, typed another way', ' HTTPS://github.example.com:443/mcp', false],
    ['another address', 'https://other.example.com/mcp', true],
    ['what is no address yet', 'https://', true]
  ])('tells whether a server is moved, with %s', (_case, url, expected) => {
    expect(isMoved(github, { url })).toBe(expected);
  });
});
