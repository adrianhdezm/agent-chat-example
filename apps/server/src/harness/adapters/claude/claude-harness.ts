import path from 'node:path';

import { askStatus } from '../../../platform/lib/ask-status.ts';
import type { Harness, HarnessSession, LoginCheck } from '../../harness.interface.ts';
import { addressBelow, loginCheckFrom } from '../../helpers/login-check.helper.ts';
import { type ClaudeHarnessOptions, claudeOptionsIn } from './claude-options.ts';
import { ClaudeSession } from './claude-session.ts';
import { ANTHROPIC_URL } from './claude.constants.ts';

/**
 * Runs Claude agents, each in a folder that is the only one it can change besides the temporary ones.
 * A session that continues another reads what was said from the SDK's transcript, in `home` under `projects/`. That is a folder of
 * the app's own, rather than `~/.claude`.
 */
export class ClaudeHarness implements Harness {
  readonly id = 'claude';
  readonly home: string;
  readonly #options: ClaudeHarnessOptions;

  constructor(home: string, options: ClaudeHarnessOptions) {
    // Not an option of the SDK: it looks for a session from this process, and runs it in one that gets the same environment.
    process.env.CLAUDE_CONFIG_DIR = home;
    this.home = home;
    this.#options = options;
  }

  hasCredentials(): boolean {
    const { apiKey, authToken } = this.#options.login ?? {};
    return (authToken ?? apiKey) !== undefined;
  }

  /** The SDK has no way to try a login but a message to a model, so the key is asked for the models there are, which costs nothing. */
  async checkLogin(signal: AbortSignal): Promise<LoginCheck> {
    const { apiKey = '', authToken, baseUrl = ANTHROPIC_URL } = this.#options.login ?? {};
    const login: Record<string, string> = authToken === undefined ? { 'x-api-key': apiKey } : { authorization: `Bearer ${authToken}` };
    const status = await askStatus(addressBelow(baseUrl, 'v1/models?limit=1'), { ...login, 'anthropic-version': '2023-06-01' }, signal);
    return loginCheckFrom(status);
  }

  start({ profile, cwd, skillsFolder, mcp, ...continued }: Parameters<Harness['start']>[0]): HarnessSession {
    // Those a message can call, as `claudeOptionsIn` has Claude read them: a plugin named for its folder.
    const names = profile.skills.filter(({ invocableBy }) => invocableBy !== 'agent').map(({ name }) => name);
    const skills = skillsFolder === undefined || profile.skills.length === 0 ? undefined : { plugin: path.basename(skillsFolder), names };
    return new ClaudeSession(claudeOptionsIn({ cwd, skillsFolder, mcp }, this.#options, profile), { ...continued, skills });
  }
}
