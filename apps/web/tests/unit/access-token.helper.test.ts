import { describe, expect, it } from 'vitest';

import { describeLoss, serversWithToken, tokensIn, withTokenIds, withTokenNames } from '~/helpers/access-token.helper';

import { accessTokenOf, mcpServerOf } from '../utils/stub-api';

const git = accessTokenOf(1, 'git');
const work = accessTokenOf(2, 'git-work');
const tokens = [git, work];
const url = `https://a.example.com/{${work.id}}/mcp?key={${git.id}}&again={${work.id}}`;
const shown = 'https://a.example.com/{git-work}/mcp?key={git}&again={git-work}';

describe('access-token.helper', () => {
  it('shows the tokens of an address by their names, and takes the names back', () => {
    expect(withTokenNames(url, tokens)).toBe(shown);
    expect(withTokenIds(shown, tokens)).toBe(url);
  });

  it('leaves what is no token, or not there yet, as it is', () => {
    expect(withTokenIds('https://a.example.com/{nobody}/git-work/{git-', tokens)).toBe('https://a.example.com/{nobody}/git-work/{git-');
    expect(withTokenNames(url, [])).toBe(url);
  });

  it('knows a server by a token in its address, as by one in a header', () => {
    const search = { ...mcpServerOf(1, 'search'), url };
    const tracker = { ...mcpServerOf(2, 'tracker'), headers: [{ name: 'X-Key', text: '', tokenId: git.id }] };

    expect(serversWithToken(git.id, [search, tracker, mcpServerOf(3, 'open')])).toEqual([search, tracker]);
    expect(tokensIn(search, tokens)).toEqual(tokens);
    expect(describeLoss(git.id, [search, tracker])).toMatch(/^It cannot be deleted while it is in the address of search\./);
    expect(describeLoss(git.id, [tracker])).toMatch(/Used by tracker\.$/);
  });
});
