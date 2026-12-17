import { describe, expect, it } from 'vitest';

import { branchNameSchema, repositoryNameSchema } from '../src/github.ts';

describe('github', () => {
  it.each([
    'me/app',
    ' https://github.com/me/app ',
    'https://github.com/me/app.git',
    'https://github.com/me/app/',
    'git@github.com:me/app.git'
  ])('reads "%s" as me/app', (address) => {
    expect(repositoryNameSchema.parse(address)).toBe('me/app');
  });

  it.each([
    'app',
    'https://gitlab.com/me/app',
    'https://token@github.com/me/app',
    'https://github.com.evil.example/me/app',
    'https://github.com/me/app/tree/main',
    'http://github.com/me/app',
    'ext::sh -c touch% /tmp/x',
    '--upload-pack=touch/x',
    '-me/app',
    'me/..',
    'me/app; rm',
    '../../etc/passwd',
    ''
  ])('refuses "%s"', (address) => {
    expect(repositoryNameSchema.safeParse(address).success).toBe(false);
  });

  it.each(['main', 'feat/one', 'claude/registry-sample-app-v2', 'fix/ABC-1_x.y'])('takes the branch %s', (name) => {
    expect(branchNameSchema.safeParse(name).success).toBe(true);
  });

  it.each(['-f', '--force', '', 'a b', 'a..b', 'a*', 'a?', 'a:b', '/a', 'a/', 'a//b', '.a', 'a.', 'a@{1}', 'a\nb'])(
    'refuses the branch "%s"',
    (name) => {
      expect(branchNameSchema.safeParse(name).success).toBe(false);
    }
  );
});
