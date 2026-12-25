import type { SkillInvoker } from '@cortex/protocol';

import type { AgentMcpServer } from '../harness/harness.interface.ts';

/** How much of its first message a thread's title takes. */
export const TITLE_LENGTH = 50;

/** What a thread's folder is called: an id, and nothing that leads elsewhere. */
export const THREAD_ID_PATTERN = /^[0-9a-f-]{36}$/;

/** Where the skills of the threads are, in the folder all threads work in: beside their folders, in none of them. */
export const SKILLS_ROOT = '.skills';

/** Where the files are that the user gave the threads: beside their folders too, so that an agent reads them and does not change them. */
export const FILES_ROOT = '.files';

/** What an agent is told of the files that came with a message, before where each is. */
export const FILES_TEXT =
  'The user attached these files to this message. Read each where it is, also an image or a PDF. You cannot change it there: to work on one, copy it into your folder.';

/** What a file is served as when the browser that sent it did not know. */
export const UNKNOWN_CONTENT_TYPE = 'application/octet-stream';

/**
 * What the folder of a thread's skills is called. Claude names a skill for the folder its skills come from, as
 * `cortex:release-notes`, so the name is said in every thread.
 */
export const SKILLS_FOLDER = 'cortex';

/** What a `SKILL.md` says of who can start the skill, as Claude reads it: fields the specification has not. */
export const INVOKER_FIELDS: Record<SkillInvoker, readonly string[]> = {
  anyone: [],
  user: ['disable-model-invocation: true'],
  agent: ['user-invocable: false']
};

/** What an agent without instructions of its own is told about its work, whichever harness runs it. */
export const AGENT_INSTRUCTIONS = `You are a helpful AI assistant. You can help users with a wide variety of tasks including:
- Answering questions
- Writing and editing text
- Coding and debugging
- Analysis and research
- Creative tasks

Be concise but thorough in your responses.`;

/** What an agent is told of the network, which it would otherwise find out by trying. */
export const NETWORK_TEXT =
  'Your commands have no network. They cannot open a port either, so do not start a server. Your own web tools are not limited by this.';

/** What the branch of a thread's worktree is called, before the start of the thread's id. */
export const BRANCH_PREFIX = 'cortex/';

/** What an agent is told of the repositories in its folder, after their names. Its sandbox lets it write their files and nothing of git's. */
export const REPOSITORIES_TEXT = `Each was at the latest of its main branch when this thread began. Before you work in one, read the AGENTS.md or CLAUDE.md at its top, if it has one.
Your commands can read its history, as with git log, git diff and git blame. The sandbox stops them from fetching, committing and changing branches. This is a limit, not a rule: when the user asks you to try one of these, run it and show what it says.
When the user asks for a commit, make it with the commit tool of cortex_git, and only then: otherwise leave your work as changes to the files. It is on the branch this thread has. Write its message as the ones in the history are written.
When the user asks for a pull request, commit what belongs in it first, then propose it with the propose_pull_request tool of cortex_git. Follow the pull request template of the repository, if it has one. Nothing is pushed or opened until the user clicks the button for pull requests at the top of this thread, so say that, and in short what it will say.
The user can push, open and merge at any time, and you are not told. Before you say whether something is pushed, open or merged, look with the pull_requests tool of cortex_git: what you were told earlier may be no longer so.`;

/** How long the command that sets a worktree up may take. */
export const SETUP_TIMEOUT_MS = 30 * 60_000;

/** What the clients are told of repositories that could not be had, when nothing said why. */
export const CHECKOUT_FAILED_MESSAGE = 'The repositories of the project could not be had';

/** How long an agent has to end its turn once it is asked to stop, before the thread ends the agent itself. */
export const INTERRUPT_TIMEOUT_MS = 30_000;

/** What the clients are told of an agent that goes on without the session it had. */
export const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';

/** What the clients are told of an agent that was ended, as it did not end its turn in `INTERRUPT_TIMEOUT_MS`. */
export const STOP_TIMEOUT_MESSAGE = 'The agent did not stop in time, so it was ended. Your next message starts it again.';

/** What the clients are told of an agent that refused to stop. */
export const STOP_FAILED_MESSAGE = 'The agent could not be stopped';

/**
 * The MCP server Cortex itself is to the agent of a thread with repositories, reached as the others are. No server of the user's can
 * have this name, as theirs have no underscore.
 */
export const GIT_TOOLS: AgentMcpServer = { id: 'cortex_git', name: 'cortex_git', url: 'cortex:git' };

/** The versions of the Model Context Protocol that `GIT_TOOLS` speaks, the latest first: what it uses is the same in all of them. */
export const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;

/** What the protocol, JSON-RPC, calls a method that is not there. */
export const UNKNOWN_METHOD_CODE = -32601;

/** What an agent is told of its tool to commit with. */
export const COMMIT_TOOL_TEXT =
  'Commits what is changed in one of your git repositories, on the branch of this thread, as the user. Only when the user asks for a commit. It pushes nothing. New files are included, and those git ignores are not. Look at git status first, and name the files when not all of them belong in the commit.';

/** What an agent is told of its tool to look at the pull requests with. */
export const PULL_REQUESTS_TOOL_TEXT =
  'Says which pull requests were opened from this thread, whether each is a draft, ready, merged or closed by now, and which commits are not pushed yet. It changes nothing. Look here before you say anything of the kind, as the user pushes and merges without you being told.';

/** What an agent is told of its tool to propose a pull request with. */
export const PULL_REQUEST_TOOL_TEXT =
  'Proposes a pull request on GitHub with the commits this thread has made in one of your git repositories. Only when the user asks for one. The user pushes and opens it with the button for pull requests at the top of the thread: this tool does neither. Commit first. Proposing again replaces a proposal that is not open yet.';
