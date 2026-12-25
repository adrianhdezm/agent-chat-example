import { describe, expect, it } from 'vitest';

import type { PullRequest, PullRequestPush } from '@cortex/protocol';

import { pullRequestsText } from '../../../src/thread/helpers/pull-requests-text.helper.ts';

const url = 'https://github.com/acme/api/pull/7';
const merged: PullRequest = { repository: 'api', githubName: 'acme/api', number: 7, title: 'One', url, state: 'merged' };
const push: PullRequestPush = {
  repository: 'api',
  githubName: 'acme/api',
  pullRequestId: null,
  number: null,
  title: 'Two',
  commit: 'a'.repeat(40),
  commitCount: 2
};

describe('pull-requests-text.helper', () => {
  it('says that nothing is pushed while there is none', () => {
    expect(pullRequestsText({ opened: [], pushes: [{ ...push, commitCount: 1 }], error: null })).toBe(
      'No pull request was opened from this thread, and none of its commits are pushed.\n1 commit in api is in no open or merged pull request yet.'
    );
  });

  it('says how far each is, and what is in none', () => {
    const web: PullRequest = { ...merged, repository: 'web', number: 3, state: 'draft' };
    expect(pullRequestsText({ opened: [merged, web], pushes: [push], error: null })).toBe(
      [
        `api: #7 "One" is merged: ${url}`,
        `web: #3 "One" is draft: ${url}`,
        '2 commits in api are in no open or merged pull request yet.',
        'All that is committed in web is pushed.'
      ].join('\n')
    );
  });

  it('says when it may be out of date', () => {
    expect(pullRequestsText({ opened: [merged], pushes: [], error: 'No login.' })).toMatch(/as it was last: No login\.$/);
  });
});
