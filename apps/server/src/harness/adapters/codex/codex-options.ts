import path from 'node:path';

import type { QueryOptions } from '@cortex/codex-agent';
import { type ModelId, effortOn } from '@cortex/protocol';

import { CREDENTIAL_VARIABLES, SANDBOX_VARIABLES } from '../../harness.constants.ts';
import type { AgentProfile } from '../../harness.interface.ts';
import { CONFIG, DEFAULT_MODEL, SKILLS_TEXT, START_NEW_IF_RESUME_FAILS } from './codex.constants.ts';

/** What Codex logs in with and where, and the `codex` to run in place of the one `@openai/codex` installed, as tests do. */
export interface CodexHarnessOptions extends Pick<QueryOptions, 'apiKey' | 'gateway' | 'codexPath'> {
  /** What commands cannot read. */
  readonly privatePaths?: readonly string[];
  /** The model of an agent that names none. */
  readonly defaultModel?: ModelId<'codex'> | undefined;
}

/** Where a session works, and where it reads the skills of its agent from, when the agent has some. */
export interface CodexFolders {
  readonly cwd: string;
  readonly skillsFolder?: string | undefined;
}

/**
 * Where a session runs and what it can do: the same for a session that continues another. `home` is where Codex keeps everything.
 *
 * Codex is given the folder of the skills, so that a message can name one. Its own list of skills for the model stays off, as it
 * would have the machine's with them: the agent is told of its skills in its instructions, as that list would.
 */
export function codexOptionsIn(
  { cwd, skillsFolder }: CodexFolders,
  { home, apiKey, gateway, codexPath, privatePaths = [], defaultModel = DEFAULT_MODEL }: CodexHarnessOptions & { readonly home: string },
  { model, effort, instructions, skills }: AgentProfile
): QueryOptions {
  const runsOn = model ?? defaultModel;
  const skillsRoot = skillsFolder !== undefined && skills.length > 0 ? path.join(skillsFolder, 'skills') : undefined;
  const listed = skills.map(
    ({ name, description }) => `- ${name}: ${description} (file: ${path.join(skillsRoot ?? '', name, 'SKILL.md')})`
  );
  // Said each time, as a setting of the session, so that what the thread shows is what the model is asked.
  const asked = effortOn(runsOn, effort);
  // The variables of the server without its keys: Codex is given its own as an option.
  const keys: readonly string[] = CREDENTIAL_VARIABLES;
  const environment = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !keys.includes(entry[0]))
  );
  return {
    cwd,
    model: runsOn,
    developerInstructions: skillsRoot === undefined ? instructions : [instructions, SKILLS_TEXT, listed.join('\n')].join('\n\n'),
    ...(skillsRoot === undefined ? {} : { skillRoots: [skillsRoot] }),
    // Nobody can answer a question about a command, as with Claude's `dontAsk`.
    approvalPolicy: 'never',
    startNewIfResumeFails: START_NEW_IF_RESUME_FAILS,
    apiKey,
    gateway,
    permissions: { privatePaths },
    config: asked === null ? CONFIG : { ...CONFIG, model_reasoning_effort: asked },
    env: { ...environment, ...SANDBOX_VARIABLES, CODEX_HOME: home },
    codexPath
  };
}
