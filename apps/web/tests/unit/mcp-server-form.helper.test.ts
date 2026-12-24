import { describe, expect, it } from 'vitest';

import { fieldsOf, isMoved, nextHeader, readFields } from '~/helpers/mcp-server-form.helper';

import { accessTokenOf, mcpServerOf } from '../utils/stub-api';

const authorization = { name: 'Authorization', text: 'Bearer', tokenId: accessTokenOf(1, 'github').id };
const github = { ...mcpServerOf(1, 'github'), headers: [authorization] };
const fields = fieldsOf(github);
const team = { name: 'X-Team', text: 'design', tokenId: null };

describe('mcp-server-form.helper', () => {
  it('starts from the server, or from nothing for a new one', () => {
    expect(fields).toEqual({ name: 'github', url: github.url, headers: [authorization] });
    expect(fieldsOf(undefined)).toEqual({ name: '', url: '', headers: [] });
  });

  it('reads a server from the form, without the space around what was typed', () => {
    expect(readFields({ ...fields, name: ' github ', headers: [{ ...team, name: ' X-Team', text: 'design ' }] })).toEqual({
      name: 'github',
      url: github.url,
      headers: [team]
    });
  });

  it.each([
    ['a name that is none', { name: 'Git Hub' }, /^Name the server in lowercase letters/],
    ['an address that is none', { url: 'github' }, /^Give the whole address/],
    ['an address without encryption', { url: 'http://github.example.com/mcp' }, /^Give the whole address/],
    ['an address with a key', { url: 'https://github.example.com/mcp?api_key=abc' }, /^This address has a key in it/],
    ['an address with a token there is not', { url: 'https://github.example.com/{nobody}/mcp' }, /^There is no token named "nobody"/],
    [
      'an address with a token for a computer',
      { url: `https://{${authorization.tokenId}}.example.com/mcp` },
      /^A token can be in the path/
    ],
    ['a header without a name', { headers: [authorization, { ...team, name: ' ' }] }, /^Name header 2/],
    ['a header it cannot set', { headers: [{ ...team, name: 'Host' }] }, /^"Host" is not a header you can set/],
    ['a header that says nothing', { headers: [{ ...team, text: '' }] }, /^Give X-Team a text or a token/],
    ['a header with a character none can have', { headers: [{ ...team, text: 'ü' }] }, /^The text of X-Team is too long, or/],
    ['a key typed as text', { headers: [{ ...team, name: 'X-Api-Key' }] }, /^Pick a token for X-Api-Key/],
    ['one header twice', { headers: [team, { ...team, name: 'x-team' }] }, /^No two headers/],
    [
      'too many headers',
      { headers: Array.from({ length: 11 }, (_, at) => ({ ...team, name: `X-${String(at)}` })) },
      /^A server can have up to 10/
    ]
  ])('says why a server with %s cannot be saved', (_case, changes, message) => {
    expect(readFields({ ...fields, ...changes })).toEqual(expect.stringMatching(message));
  });

  it('starts a header as the one most servers ask for, and the next ones empty', () => {
    expect(nextHeader([team])).toEqual({ ...authorization, tokenId: null });
    expect(nextHeader([{ ...authorization, name: 'authorization' }])).toEqual({ name: '', text: '', tokenId: null });
  });

  it.each([
    ['the same address', github.url, false],
    ['the same address, typed another way', ' HTTPS://github.example.com:443/mcp', false],
    ['another address', 'https://other.example.com/mcp', true],
    ['what is no address yet', 'https://', false]
  ])('tells whether a server is moved, with %s', (_case, url, expected) => {
    expect(isMoved(github, { url })).toBe(expected);
  });
});
