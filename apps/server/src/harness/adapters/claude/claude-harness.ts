import path from 'node:path';

import type { Harness, HarnessSession } from '../../harness.interface.ts';
import { type ClaudeHarnessOptions, claudeOptionsIn } from './claude-options.ts';
import { ClaudeSession } from './claude-session.ts';

/**
 * Runs Claude agents, each in a folder that is the only one it can change besides the temporary ones.
 * A session that continues another reads what was said from the SDK's transcript, in `home` under `projects/`. That is a folder of
 * the app's own, rather than `~/.claude`.
 */
export class ClaudeHarness implements Harness {
  readonly id = 'claude';
  readonly #options: ClaudeHarnessOptions;

  constructor(home: string, options: ClaudeHarnessOptions) {
    // Not an option of the SDK: it looks for a session from this process, and runs it in one that gets the same environment.
    process.env.CLAUDE_CONFIG_DIR = home;
    this.#options = options;
  }

  start({ profile, cwd, skillsFolder, mcp, ...continued }: Parameters<Harness['start']>[0]): HarnessSession {
    // Those a message can call, as `claudeOptionsIn` has Claude read them: a plugin named for its folder.
    const names = profile.skills.filter(({ invocableBy }) => invocableBy !== 'agent').map(({ name }) => name);
    const skills = skillsFolder === undefined || profile.skills.length === 0 ? undefined : { plugin: path.basename(skillsFolder), names };
    return new ClaudeSession(claudeOptionsIn({ cwd, skillsFolder, mcp }, this.#options, profile), { ...continued, skills });
  }
}
