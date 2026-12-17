import { z } from 'zod';

import { GITHUB_HOST, gitHubRepositorySchema, joinRepositoryName, splitRepositoryName } from '@cortex/protocol';

import { CommandError, runCommand } from '../helpers/run-command.helper.ts';
import type { GitHub } from '../models/github.model.ts';

const answerSchema = gitHubRepositorySchema.omit({ fullName: true }).extend({ path: z.string() });

/** What `gh` exits with when it has no login. */
const LOGGED_OUT = 4;

const REPOSITORY = '{mainBranch: .default_branch, canPush: (.permissions.push // false), path: .full_name}';

/**
 * Whether `gh` has a login for a host. Asked before anything else of another host than github.com: `gh` sends its requests to whatever
 * host it is given, and with them the token in `GH_ENTERPRISE_TOKEN`, when that is set. This one it answers from what it has saved.
 */
async function hasLogin(host: string): Promise<boolean> {
  if (host === GITHUB_HOST) {
    return true;
  }
  try {
    await runCommand('gh', ['auth', 'status', '--hostname', host]);
    return true;
  } catch (err) {
    // It also fails when the host does not answer, or no longer takes the login: what is asked next says so.
    if (err instanceof CommandError && !err.isMissing) {
      return !err.message.includes('not logged in');
    }
    throw err;
  }
}

function api(host: string, ...args: string[]): Promise<string> {
  return runCommand('gh', ['api', '--hostname', host, ...args]);
}

/** GitHub through `gh`, with the logins it has on this machine. */
export function createGitHub(): GitHub {
  return {
    async status(host) {
      try {
        if (!(await hasLogin(host))) {
          return { status: 'logged_out' };
        }
        const account = await api(host, 'user', '--jq', '.login');
        return { status: 'ready', account: account.trim() };
      } catch (err) {
        if (!(err instanceof CommandError)) {
          throw err;
        }
        if (err.isMissing) {
          return { status: 'not_installed' };
        }
        return { status: err.exitCode === LOGGED_OUT || err.message.includes('HTTP 401') ? 'logged_out' : 'unreachable' };
      }
    },
    async repository(fullName) {
      const { host, path } = splitRepositoryName(fullName);
      if (!(await hasLogin(host))) {
        return undefined;
      }
      try {
        const answer = await api(host, `repos/${path}`, '--jq', REPOSITORY);
        const { path: found, ...repository } = answerSchema.parse(JSON.parse(answer));
        return { ...repository, fullName: joinRepositoryName(host, found) };
      } catch (err) {
        if (err instanceof CommandError && err.message.includes('HTTP 404')) {
          return undefined;
        }
        throw err;
      }
    },
    async branches(fullName) {
      const { host, path } = splitRepositoryName(fullName);
      if (!(await hasLogin(host))) {
        return [];
      }
      const answer = await api(host, '--paginate', `repos/${path}/branches?per_page=100`, '--jq', '.[].name');
      return answer.split('\n').filter((name) => name !== '');
    }
  };
}
