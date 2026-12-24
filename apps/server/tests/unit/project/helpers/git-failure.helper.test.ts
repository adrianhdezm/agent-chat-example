import { describe, expect, it } from 'vitest';

import { failureOf } from '../../../../src/project/helpers/git-failure.helper.ts';

describe('git-failure.helper', () => {
  it.each([
    ['what git says is fatal', 'warning: old\nfatal: no such branch\nhint: try another', 'no such branch'],
    [
      'the cause of a connection that failed',
      'git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.\n\nPlease make sure',
      'git@github.com: Permission denied (publickey).'
    ],
    ['the last line of a program that marks none', 'one\ntwo\n', 'two'],
    ['nothing of a login', "fatal: unable to access 'https://me:secret@example.com/x/'", "unable to access 'https://example.com/x/'"],
    ['something for nothing', '', 'it did not say why']
  ])('says %s', (_case, stderr, expected) => {
    expect(failureOf(stderr)).toBe(expected);
  });
});
