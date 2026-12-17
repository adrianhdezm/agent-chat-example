import { gitHubRepositorySchema } from '@cortex/protocol';

import { CommandError, runCommand } from '../helpers/run-command.helper.ts';
import type { GitHub } from '../models/github.model.ts';

/** What `gh` exits with when it has no login. */
const LOGGED_OUT = 4;

const REPOSITORY = '{fullName: .full_name, mainBranch: .default_branch, canPush: (.permissions.push // false)}';

/** GitHub through `gh`, with the login it has on this machine. */
export function createGitHub(): GitHub {
  return {
    async status() {
      try {
        const account = await runCommand('gh', ['api', 'user', '--jq', '.login']);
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
      try {
        const answer = await runCommand('gh', ['api', `repos/${fullName}`, '--jq', REPOSITORY]);
        return gitHubRepositorySchema.parse(JSON.parse(answer));
      } catch (err) {
        if (err instanceof CommandError && err.message.includes('HTTP 404')) {
          return undefined;
        }
        throw err;
      }
    },
    async branches(fullName) {
      const answer = await runCommand('gh', ['api', '--paginate', `repos/${fullName}/branches?per_page=100`, '--jq', '.[].name']);
      return answer.split('\n').filter((name) => name !== '');
    }
  };
}
