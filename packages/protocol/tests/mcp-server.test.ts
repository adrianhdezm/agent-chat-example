import { describe, expect, it } from 'vitest';

import { mcpServerNameSchema, mcpServerTokenSchema, mcpServerUrlSchema } from '../src/index.ts';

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
    'file:///etc/passwd',
    `https://tools.example.com/${'x'.repeat(2000)}`
  ])('refuses the address "%s"', (url) => {
    expect(mcpServerUrlSchema.safeParse(url).success).toBe(false);
  });

  it('takes a token without the space around it, as one is pasted', () => {
    expect(mcpServerTokenSchema.parse(' ghp_a1/b+c=\n')).toBe('ghp_a1/b+c=');
  });

  it.each(['', ' ', 'Bearer abc', 'a\r\nX-Other: b', 'tökén', 'x'.repeat(8193)])('refuses the token %j', (token) => {
    expect(mcpServerTokenSchema.safeParse(token).success).toBe(false);
  });
});
