import { z } from 'zod';

/** How far a pull request is on GitHub. A `ready` one is open and no draft; a `closed` one was closed without being merged. */
export const pullRequestStateSchema = z.enum(['draft', 'ready', 'merged', 'closed']);
export type PullRequestState = z.infer<typeof pullRequestStateSchema>;

/** A pull request that was opened from a thread. */
export const pullRequestSchema = z.object({
  /** The name of the repository in the thread. */
  repository: z.string(),
  /** The `owner/name` of the repository on GitHub. */
  githubName: z.string(),
  number: z.int().positive(),
  title: z.string(),
  /** Its page on GitHub. */
  url: z.url({ protocol: /^https$/ }),
  state: pullRequestStateSchema
});
export type PullRequest = z.infer<typeof pullRequestSchema>;

/** What a thread committed in a repository on GitHub and nobody pushed yet: it goes to the pull request that is open, or makes one. */
export const pullRequestPushSchema = z.object({
  repository: z.string(),
  githubName: z.string(),
  /** The pull request it is for, which is open or was proposed by the agent; null when it makes one that says what the commits do. */
  pullRequestId: z.uuid().nullable(),
  /** The number of the one that is open; null when this opens one. */
  number: z.int().positive().nullable(),
  title: z.string(),
  /** The last commit on the thread's branch, up to which it is pushed. */
  commit: z.string(),
  commitCount: z.int().positive()
});
export type PullRequestPush = z.infer<typeof pullRequestPushSchema>;

/** The pull requests of a thread, `GET /api/threads/:id/pull-requests`. */
export const threadPullRequestsSchema = z.object({
  /** By repository, the latest first. */
  opened: pullRequestSchema.array(),
  /** At most one for each repository. */
  pushes: pullRequestPushSchema.array(),
  /** Why GitHub could not be asked how far they are, which is then as it was last; null when it was. */
  error: z.string().nullable()
});
export type ThreadPullRequests = z.infer<typeof threadPullRequestsSchema>;

/**
 * The body of `POST /api/threads/:id/pull-requests`: which repository, and the pull request and the last commit that the user was shown, so
 * that no other is pushed.
 */
export const pushPullRequestSchema = z.strictObject({
  repository: z.string(),
  pullRequestId: z.uuid().nullable(),
  commit: z.string().regex(/^[0-9a-f]{40,64}$/)
});
export type PushPullRequest = z.infer<typeof pushPullRequestSchema>;
