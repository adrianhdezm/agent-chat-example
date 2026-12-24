import { describe, expect, it } from 'vitest';

import { githubNameOf } from '../src/repository.ts';

describe('repository', () => {
  it.each([
    ['acme/api', 'acme/api'],
    [' acme/my.api_2 ', 'acme/my.api_2'],
    ['https://github.com/acme/api', 'acme/api'],
    ['https://github.com/acme/api.git', 'acme/api'],
    ['https://user:secret@github.com/acme/api', 'acme/api'],
    ['https://github.com/acme/api/tree/main/src?tab=readme', 'acme/api'],
    ['git@github.com:acme/api.git', 'acme/api'],
    ['ssh://git@github.com/acme/api.git', 'acme/api'],
    ['https://gitlab.com/acme/api', null],
    ['https://github.com/acme', null],
    ['acme', null],
    ['acme/..', null],
    ['-x/api', null],
    ['', null]
  ])('reads %j as the repository %j on GitHub', (text, name) => {
    expect(githubNameOf(text)).toBe(name);
  });
});
