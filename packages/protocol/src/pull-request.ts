import { z } from 'zod';

/**
 * A pull request of a thread's in a repository: proposed by the agent, and opened once the user has said so. It has the thread's
 * branch, so what is committed later is part of it as soon as the user has that pushed too.
 */
export const pullRequestSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Its description, in markdown; blank for none. */
  body: z.string(),
  /** Where it goes: the `owner/name` of the repository on GitHub, and the branch. */
  githubName: z.string(),
  base: z.string(),
  /** Its number and its page on GitHub; null until it is opened. */
  opened: z.object({ number: z.int().positive(), url: z.url({ protocol: /^https$/ }) }).nullable(),
  /** The last commit on the thread's branch, up to which it would be pushed now. */
  commit: z.string(),
  /** How many commits are not pushed yet. */
  unpushedCount: z.int().nonnegative()
});
export type PullRequest = z.infer<typeof pullRequestSchema>;

/** The body of `POST /api/threads/:id/pull-requests/:pullRequestId/push`: the last commit the user was shown, so that no other is pushed. */
export const pushPullRequestSchema = z.strictObject({ commit: z.string().regex(/^[0-9a-f]{40,64}$/) });
export type PushPullRequest = z.infer<typeof pushPullRequestSchema>;
