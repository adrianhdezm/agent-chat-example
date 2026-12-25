import { z } from 'zod';

/**
 * The pull request of what a thread has committed in a repository on GitHub: one there could be, or one that is open. It is of the
 * thread's branch, so what is committed later is part of it as soon as the user has that pushed too.
 */
export const pullRequestSchema = z.object({
  /** Which proposal of the agent's says its title and its description; null when they are taken from the commits. */
  proposalId: z.uuid().nullable(),
  title: z.string(),
  /** The `owner/name` of the repository it goes to. */
  githubName: z.string(),
  /** Its number and its page on GitHub; null until it is opened. */
  opened: z.object({ number: z.int().positive(), url: z.url({ protocol: /^https$/ }) }).nullable(),
  /** The last commit on the thread's branch, up to which it would be pushed now. */
  commit: z.string(),
  /** How many commits are not pushed yet. */
  unpushedCount: z.int().nonnegative()
});
export type PullRequest = z.infer<typeof pullRequestSchema>;

/**
 * The body of `POST /api/threads/:id/pull-requests`: which repository, and the proposal and the last commit that the user was shown, so that
 * no other is pushed.
 */
export const pushPullRequestSchema = z.strictObject({
  repository: z.string(),
  proposalId: z.uuid().nullable(),
  commit: z.string().regex(/^[0-9a-f]{40,64}$/)
});
export type PushPullRequest = z.infer<typeof pushPullRequestSchema>;
