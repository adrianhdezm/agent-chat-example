import type { ThreadPullRequests } from '@cortex/protocol';

/** What an agent is told of the pull requests of its thread: how far each is, and which commits are in none. */
export function pullRequestsText({ opened, pushes, error }: ThreadPullRequests): string {
  const waiting = pushes.map(({ repository, commitCount }) =>
    commitCount === 1
      ? `1 commit in ${repository} is in no open or merged pull request yet.`
      : `${String(commitCount)} commits in ${repository} are in no open or merged pull request yet.`
  );
  if (opened.length === 0) {
    return ['No pull request was opened from this thread, and none of its commits are pushed.', ...waiting].join('\n');
  }
  const done = [...new Set(opened.map(({ repository }) => repository))]
    .filter((name) => pushes.every(({ repository }) => repository !== name))
    .map((name) => `All that is committed in ${name} is pushed.`);
  return [
    ...opened.map(({ repository, number, title, state, url }) => `${repository}: #${String(number)} "${title}" is ${state}: ${url}`),
    ...waiting,
    ...done,
    ...(error === null ? [] : [`GitHub could not be asked, so this is as it was last: ${error}`])
  ].join('\n');
}
