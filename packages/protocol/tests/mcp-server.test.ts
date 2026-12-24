import { describe, expect, it } from 'vitest';

import {
  mcpServerHeaderNameSchema,
  mcpServerHeaderSchema,
  mcpServerNameSchema,
  mcpServerUrlSchema,
  newMcpServerSchema,
  tokenIdsOf
} from '../src/index.ts';

const tokenId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('mcp-server', () => {
  it.each(['github', 'issue-tracker', 'v2'])('takes the name %s', (name) => {
    expect(mcpServerNameSchema.safeParse(name).success).toBe(true);
  });

  it.each(['', 'GitHub', 'issue tracker', '-git', 'git-', 'a--b', 'a_b', 'n'.repeat(33)])('refuses the name "%s"', (name) => {
    expect(mcpServerNameSchema.safeParse(name).success).toBe(false);
  });

  it.each([
    [' HTTPS://Tools.Example.com ', 'https://tools.example.com/'],
    ['https://tools.example.com:443/mcp?set=all', 'https://tools.example.com/mcp?set=all'],
    [
      'https://tools.example.com/mcp?keywords=a&max_tokens=5&path=token',
      'https://tools.example.com/mcp?keywords=a&max_tokens=5&path=token'
    ],
    [
      ` HTTPS://Tools.example.com/s/{${tokenId}}/mcp?api_key={${tokenId}}`,
      `https://tools.example.com/s/{${tokenId}}/mcp?api_key={${tokenId}}`
    ],
    ['http://localhost:4000/mcp', 'http://localhost:4000/mcp'],
    ['http://127.1:4000', 'http://127.0.0.1:4000/'],
    ['http://[::1]:4000/mcp', 'http://[::1]:4000/mcp'],
    ['https://tools.example.com/@team/mcp', 'https://tools.example.com/@team/mcp']
  ])('writes the address %s as %s', (typed, url) => {
    expect(mcpServerUrlSchema.parse(typed)).toBe(url);
  });

  it.each([
    '',
    'tools.example.com',
    'http://tools.example.com/mcp',
    'http://localhost.example.com/mcp',
    'http://127.0.0.1.example.com/mcp',
    'http://localhost@tools.example.com/mcp',
    'http://192.168.1.4/mcp',
    'https://me:secret@tools.example.com/mcp',
    'https://token@tools.example.com/mcp',
    'https://tools.example.com/mcp#part',
    'https://tools.example.com/mcp?api_key=a',
    'https://tools.example.com/mcp?set=all&tavilyApiKey=a',
    'https://tools.example.com/mcp?sig=a',
    'https://tools.example.com/mcp?token',
    'https://{github}.example.com/mcp',
    `https://{${tokenId}}/mcp`,
    `https://{${tokenId}}.example.com/mcp`,
    `https://tools.example.com:{${tokenId}}/mcp`,
    `https://{${tokenId}}@tools.example.com/mcp`,
    'https://tools.example.com/{github}/mcp',
    'https://tools.example.com/%7Bgithub%7D/mcp',
    'file:///etc/passwd',
    `https://tools.example.com/${'x'.repeat(2000)}`
  ])('refuses the address "%s"', (url) => {
    expect(mcpServerUrlSchema.safeParse(url).success).toBe(false);
  });

  it('tells which tokens a server is sent, in its address and its headers', () => {
    const other = '11111111-2222-4333-8444-555555555555';

    expect(
      tokenIdsOf({
        url: `https://a.example.com/{${tokenId}}/mcp`,
        headers: [
          { name: 'X-Team', text: 'design', tokenId: null },
          { name: 'X-Api-Key', text: '', tokenId: other }
        ]
      })
    ).toEqual([tokenId, other]);
  });

  it.each(['Authorization', 'X-Api-Key', 'API_KEY', 'X-MCP-Toolsets'])('takes the header %s', (name) => {
    expect(mcpServerHeaderNameSchema.safeParse(name).success).toBe(true);
  });

  it.each([
    '',
    'X Api Key',
    'Authorization:',
    'a\r\nb',
    'Host',
    'content-LENGTH',
    'Mcp-Session-Id',
    'Proxy-Authorization',
    'x'.repeat(101)
  ])('refuses the header %j', (name) => {
    expect(mcpServerHeaderNameSchema.safeParse(name).success).toBe(false);
  });

  it.each([
    ['a text', { name: 'X-Team', text: ' design ', tokenId: null }, { name: 'X-Team', text: 'design', tokenId: null }],
    ['a token', { name: 'X-Api-Key', text: '', tokenId }, { name: 'X-Api-Key', text: '', tokenId }],
    ['both', { name: 'Authorization', text: 'Bearer', tokenId }, { name: 'Authorization', text: 'Bearer', tokenId }]
  ])('takes a header with %s', (_what, typed, header) => {
    expect(mcpServerHeaderSchema.parse(typed)).toEqual(header);
  });

  it.each([
    ['nothing to say', { name: 'X-Team', text: ' ', tokenId: null }, 'text'],
    ['a second line', { name: 'X-Team', text: 'a\r\nX-Other: b', tokenId: null }, 'text'],
    ['a character none can have', { name: 'X-Team', text: 'tökén', tokenId: null }, 'text'],
    ['a text that is too long', { name: 'X-Team', text: 'x'.repeat(2001), tokenId: null }, 'text'],
    ['a token that is no id', { name: 'X-Team', text: '', tokenId: 'github' }, 'tokenId']
  ])('refuses a header with %s, and says where', (_what, header, part) => {
    expect(mcpServerHeaderSchema.safeParse(header).error?.issues[0]?.path).toEqual([part]);
  });

  it.each([
    'Authorization',
    'x-api-key',
    'X-Auth',
    'X-Auth-Token',
    'Cookie',
    'Client-Secret',
    'X-Password',
    'X-Credential',
    'X-Session-Id',
    'X-Signature',
    'X-JWT',
    'GitHub-PAT'
  ])('takes no key as the text of %s, which needs a token', (name) => {
    expect(mcpServerHeaderSchema.safeParse({ name, text: 'a', tokenId: null }).error?.issues[0]?.path).toEqual(['tokenId']);
    expect(mcpServerHeaderSchema.safeParse({ name, text: 'a', tokenId }).success).toBe(true);
  });

  it.each(['X-Author', 'X-Team', 'X-Keywords', 'X-Path', 'X-MCP-Toolsets'])('takes %s without a token', (name) => {
    expect(mcpServerHeaderSchema.safeParse({ name, text: 'a', tokenId: null }).success).toBe(true);
  });

  it('refuses two headers with one name, in any case, and more than 10', () => {
    const withHeaders = (names: readonly string[]) =>
      newMcpServerSchema.safeParse({
        name: 'a',
        url: 'https://a.example.com',
        headers: names.map((name) => ({ name, text: 'b', tokenId: null }))
      }).success;
    const numbered = (count: number) => Array.from({ length: count }, (_, index) => `X-${String(index)}`);

    expect(withHeaders(['X-Team', 'X-Other'])).toBe(true);
    expect(withHeaders(['X-Team', 'x-team'])).toBe(false);
    expect(withHeaders(numbered(10))).toBe(true);
    expect(withHeaders(numbered(11))).toBe(false);
  });
});
