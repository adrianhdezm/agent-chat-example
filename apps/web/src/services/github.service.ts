import {
  type GitHubRepository,
  type GitHubStatus,
  gitHubRepositorySchema,
  gitHubStatusSchema,
  splitRepositoryName
} from '@cortex/protocol';

import { httpClient } from '~/lib/http-client';

/** Whether repositories can be had from a GitHub: github.com, or an Enterprise server. */
export function fetchGitHubStatus(host: string): Promise<GitHubStatus> {
  return httpClient.get('/api/github/status', gitHubStatusSchema, { host });
}

/** A repository by its full name, as `owner/name`, or `host/owner/name` on an Enterprise server. */
export function fetchGitHubRepository(fullName: string): Promise<GitHubRepository> {
  const { host, path } = splitRepositoryName(fullName);
  return httpClient.get(`/api/github/repositories/${path}`, gitHubRepositorySchema, { host });
}
