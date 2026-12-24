/** What Cortex itself is set up with, and what the package manager it was started by gives its scripts. */
const OWN_VARIABLES =
  /^(?:ANTHROPIC|CLAUDE|CODEX|CORTEX|OPENAI|npm)_|^(?:CLAUDECODE|DATABASE_URL|DEFAULT_HARNESS|INIT_CWD|LOG_LEVEL|NODE_ENV|PNPM_SCRIPT_SRC_DIR|PORT|REPOSITORIES_DIR|WORKSPACE_DIR)$/;

/** How much of what a command wrote says why it failed. */
const LINES_TOLD = 8;
const CHARACTERS_TOLD = 800;

/** The variables for a command that sets a worktree up: those of the user's, without Cortex's own, such as its keys and its database. */
export function setupVariables(env: NodeJS.ProcessEnv, folder: string): NodeJS.ProcessEnv {
  const kept = Object.entries(env).filter(([name]) => !OWN_VARIABLES.test(name));
  const places = (env.PATH ?? '').split(':').filter((place) => !place.endsWith('/node_modules/.bin'));
  return {
    ...Object.fromEntries(kept),
    PATH: places.join(':'),
    // Nobody is there to answer, and what is locked is to stay so.
    CI: 'true',
    // Else pnpm looks for a workspace in the folders above, and finds Cortex's own.
    NPM_CONFIG_WORKSPACE_DIR: folder
  };
}

/** Why the command failed, for a client: the last it wrote, without a login that an address in it has. */
export function setupFailure(output: string): string {
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const said = lines.slice(-LINES_TOLD).join('\n').slice(-CHARACTERS_TOLD);
  return said === '' ? 'it did not say why' : said.replaceAll(/:\/\/[^@/\s]+@/g, '://');
}
