import { describe, expect, it } from 'vitest';

import { websiteSchema, websitesSchema } from '../src/website.ts';

describe('website', () => {
  it.each([
    ['example.com', 'example.com'],
    [' Example.COM ', 'example.com'],
    ['https://example.com/docs?page=2#top', 'example.com'],
    ['*.github.com', '*.github.com'],
    ['registry.npmjs.org', 'registry.npmjs.org'],
    ['github.corp.internal', 'github.corp.internal'],
    ['xn--bcher-kva.example', 'xn--bcher-kva.example']
  ])('reads %s as %s', (address, website) => {
    expect(websiteSchema.parse(address)).toBe(website);
  });

  it.each([
    '*',
    '*.com',
    '**.example.com',
    'a.*.com',
    'localhost',
    'app.localhost',
    'printer.local',
    '127.0.0.1',
    '[::1]',
    'example.com:8080',
    'me:secret@example.com',
    'ftp://example.com',
    'example.com"="allow',
    ''
  ])('refuses %s: not one website, or not on the internet', (address) => {
    expect(websiteSchema.safeParse(address).error?.issues[0]?.message).toMatch(/^Write a website as example.com/);
  });

  it('takes each website once', () => {
    expect(websitesSchema.safeParse(['https://example.com', 'example.com']).success).toBe(false);
  });
});
