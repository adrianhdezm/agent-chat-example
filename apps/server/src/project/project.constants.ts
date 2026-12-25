/** The variables that keep git and what it starts from asking anyone: there is nobody to answer. */
export const UNATTENDED_VARIABLES = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_ASKPASS: '',
  SSH_ASKPASS_REQUIRE: 'never',
  GH_PROMPT_DISABLED: '1',
  // What git says is read for why it failed.
  LC_ALL: 'C'
};

/** How long git or `gh` may take for all but a clone, which has `CLONE_TIMEOUT_MS`. */
export const COMMAND_TIMEOUT_MS = 10 * 60_000;
/** How long GitHub's API has to answer: someone may be looking at a list that waits for it. */
export const GITHUB_TIMEOUT_MS = 30_000;
export const CLONE_TIMEOUT_MS = 3 * 60 * 60_000;

/** What `gh` ends with when it has no login for what it is asked. */
export const GH_LOGGED_OUT_EXIT_CODE = 4;

/** What the clients are told when git is missing, or has not come to an end in its time. */
export const GIT_MISSING_MESSAGE = 'Git is not installed on the computer Cortex runs on.';
export const TOO_LONG_MESSAGE = 'It took too long';

/** What the clients are told when `gh` is missing or has no login. */
export const GH_MISSING_MESSAGE = 'GitHub CLI is not installed on the computer Cortex runs on. Install gh there, then run gh auth login.';
export const GH_LOGGED_OUT_MESSAGE = 'GitHub CLI is not logged in. Run gh auth login on the computer Cortex runs on.';

/** What is kept of a clone the server was stopped in. */
export const CLONE_CUT_SHORT_MESSAGE = 'Cortex was stopped while it was cloning';

/** The folders of the home folder that macOS asks the user about as soon as a program looks into one: only when they open it themselves. */
export const ASKED_FOR_FOLDERS = ['Desktop', 'Documents', 'Downloads'];

/** What git is run with to compare the files of a worktree: names and lines are written as they are, and nothing of the user's watches the files. */
export const COMPARING_SETTINGS = [
  'core.quotePath=false',
  'core.fsmonitor=false',
  'core.splitIndex=false',
  'diff.suppressBlankEmpty=false',
  // From so many bytes on it takes a file for one without lines, and does not read it into memory.
  'core.bigFileThreshold=512k'
].flatMap((setting) => ['-c', setting]);

/** How a worktree is compared: nothing of the user's settings runs a program, changes how it is written, or has another repository looked into. */
export const DIFF_COMMAND = [
  'diff',
  '--no-ext-diff',
  '--no-textconv',
  '--no-color',
  '--no-relative',
  '--ignore-submodules=all',
  '--find-renames',
  '--unified=3',
  '--inter-hunk-context=0',
  '--src-prefix=a/',
  '--dst-prefix=b/'
];

/** Lists the files git does not know yet, but for those it is to ignore. One that ends in a slash is a repository. */
export const NEW_FILES_COMMAND = ['ls-files', '--others', '--exclude-standard', '-z'];

/** Lists commits, the latest first, by id and subject. Those that a merge brought are not listed. */
export const LOG_COMMAND = [
  'log',
  '-z',
  '--first-parent',
  '--no-show-signature',
  '--no-color',
  '--max-count=100',
  '--format=tformat:%H%x00%s'
];

/** Writes what commits say, the first one first. */
export const MESSAGES_COMMAND = ['log', '-z', '--reverse', '--first-parent', '--no-show-signature', '--no-color', '--format=tformat:%B'];

/** What git has beside the index of a worktree while something is under way in it that ends in a commit of its own. */
export const UNFINISHED_WORK = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'];

/** How much of what a thread changed in a repository is sent: files at all, lines of all of them, and lines and characters of one. */
export const FILES_SENT = 300;
export const LINES_SENT = 10_000;
export const FILE_LINES_SENT = 3000;
export const FILE_CHARACTERS_SENT = 300_000;
