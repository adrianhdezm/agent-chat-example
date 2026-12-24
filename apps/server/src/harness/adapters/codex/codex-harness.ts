import { hasCredentials } from '@cortex/codex-agent';

import type { Harness, HarnessSession } from '../../harness.interface.ts';
import { type CodexHarnessOptions, codexOptionsIn } from './codex-options.ts';
import { CodexSession } from './codex-session.ts';
import { codexSkillsNoteOf } from './codex-skills-note.ts';

/**
 * Runs Codex agents, each in a folder of its own and in Codex's own sandbox, through `@cortex/codex-agent`: one app server for each
 * session. A session is a Codex thread, and continues one by its id: Codex keeps what was said in `home`, under `sessions/`. It must
 * exist, and is a folder of the app's own rather than `~/.codex`: that keeps the machine's own Codex settings, MCP servers, hooks and
 * AGENTS.md out of the threads.
 */
export class CodexHarness implements Harness {
  /** Whether Codex can log in from `home`: with the key or gateway given, or with what `codex login` keeps there. */
  static readonly hasCredentials = hasCredentials;

  readonly id = 'codex';
  readonly #home: string;
  readonly #options: CodexHarnessOptions;

  constructor(home: string, options: CodexHarnessOptions = {}) {
    this.#home = home;
    this.#options = options;
  }

  start({ profile, cwd, skillsFolder, mcp, ...continued }: Parameters<Harness['start']>[0]): HarnessSession {
    const options = codexOptionsIn({ cwd, skillsFolder, mcp }, { home: this.#home, ...this.#options }, profile);
    // Only those Codex was given the folder of, and of them those a message can call: Codex has no word for a skill that is the
    // agent's alone, and reads a `/name` of one as any other text. Nor for one that is the user's alone: the note leaves it out.
    const [root] = options.skillRoots ?? [];
    const names = profile.skills.filter(({ invocableBy }) => invocableBy !== 'agent').map(({ name }) => name);
    const skills = root === undefined ? undefined : { root, names };
    return new CodexSession(options, { ...continued, skills, skillsNote: codexSkillsNoteOf(profile.skills, root) });
  }
}
