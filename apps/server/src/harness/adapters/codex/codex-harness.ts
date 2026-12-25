import { checkSavedLogin, hasCredentials } from '@cortex/codex-agent';

import { askStatus } from '../../../platform/lib/ask-status.ts';
import type { Harness, HarnessSession, LoginCheck } from '../../harness.interface.ts';
import { addressBelow, loginCheckFrom } from '../../helpers/login-check.helper.ts';
import { codexEnvironment } from './codex-environment.ts';
import { type CodexHarnessOptions, codexOptionsIn } from './codex-options.ts';
import { CodexSession } from './codex-session.ts';
import { codexSkillsNoteOf } from './codex-skills-note.ts';
import { CONFIG, LOGIN_CHECK, OPENAI_URL } from './codex.constants.ts';

/**
 * Runs Codex agents, each in a folder of its own and in Codex's own sandbox, through `@cortex/codex-agent`: one app server for each
 * session. A session is a Codex thread, and continues one by its id: Codex keeps what was said in `home`, under `sessions/`. It must
 * exist, and is a folder of the app's own rather than `~/.codex`: that keeps the machine's own Codex settings, MCP servers, hooks and
 * AGENTS.md out of the threads.
 */
export class CodexHarness implements Harness {
  readonly id = 'codex';
  readonly home: string;
  readonly #options: CodexHarnessOptions;

  constructor(home: string, options: CodexHarnessOptions = {}) {
    this.home = home;
    this.#options = options;
  }

  /** With the key or gateway given, or with what `codex login` keeps in its home. */
  hasCredentials(): boolean {
    return hasCredentials(this.home, this.#options);
  }

  /** Codex takes a key unseen, so that is asked for the models there are; a saved login Codex tries itself. */
  async checkLogin(signal: AbortSignal): Promise<LoginCheck> {
    const { apiKey, gateway, codexPath } = this.#options;
    if (apiKey !== undefined) {
      const address = addressBelow(gateway?.baseUrl ?? OPENAI_URL, 'models');
      const status = await askStatus(address, { authorization: `Bearer ${apiKey}` }, signal);
      return loginCheckFrom(status);
    }
    const saved = await checkSavedLogin({ cwd: this.home, env: codexEnvironment(this.home), config: CONFIG, codexPath }, signal);
    return LOGIN_CHECK[saved];
  }

  start({ profile, cwd, skillsFolder, mcp, ...continued }: Parameters<Harness['start']>[0]): HarnessSession {
    const options = codexOptionsIn({ cwd, skillsFolder, mcp }, { home: this.home, ...this.#options }, profile);
    // Only those Codex was given the folder of, and of them those a message can call: Codex has no word for a skill that is the
    // agent's alone, and reads a `/name` of one as any other text. Nor for one that is the user's alone: the note leaves it out.
    const [root] = options.skillRoots ?? [];
    const names = profile.skills.filter(({ invocableBy }) => invocableBy !== 'agent').map(({ name }) => name);
    const skills = root === undefined ? undefined : { root, names };
    return new CodexSession(options, { ...continued, skills, skillsNote: codexSkillsNoteOf(profile.skills, root) });
  }
}
