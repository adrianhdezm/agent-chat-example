import { describe, expect, it } from 'vitest';

import { readLicenses } from '../../vite/read-licenses';

const { cortex, packages } = await readLicenses();
const named = (name: string) => packages.find((one) => one.name === name);

describe('read-licenses', () => {
  it('has the license of Cortex', () => {
    expect(cortex).toMatch(/^MIT License/);
  });

  it.each([
    ['the client', 'react'],
    ['the server', 'express'],
    ['a package of the repo', '@openai/codex'],
    ['another package', 'scheduler'],
    ['the client, copied by a tool', 'shadcn']
  ])('has what is used by %s', (_case, name) => {
    expect(named(name)?.license).toMatch(/^(MIT|Apache-2\.0)$/);
  });

  it('leaves out what only builds or checks Cortex, and its own packages', () => {
    expect(packages.filter(({ name }) => /^(vite|eslint|vitest|@cortex\/.*|@types\/.*)$/.test(name))).toEqual([]);
  });

  it('gives the text a package comes with, and its terms where it names no license', () => {
    expect(named('react')?.text).toMatch(/Permission is hereby granted/);
    expect(named('@anthropic-ai/claude-agent-sdk')).toMatchObject({ license: null, text: expect.stringMatching(/Anthropic/) as string });
  });

  it('has a text for every package, as a copy of Cortex has to come with it', () => {
    expect(packages.filter(({ text }) => text === null).map(({ name }) => name)).toEqual([]);
  });

  it.each([
    ['react', true],
    ['@openai/codex', true],
    ['tailwindcss', true],
    ['scheduler', false]
  ])('knows whether Cortex names %s itself: %s', (name, isDirect) => {
    expect(named(name)?.isDirect).toBe(isDirect);
  });

  it('has each version once, by name', () => {
    const ids = packages.map(({ name, version }) => `${name}@${version}`);
    expect(new Set(ids).size).toBe(ids.length);
    expect(packages.map(({ name }) => name)).toEqual(packages.map(({ name }) => name).sort((one, other) => one.localeCompare(other, 'en')));
  });
});
