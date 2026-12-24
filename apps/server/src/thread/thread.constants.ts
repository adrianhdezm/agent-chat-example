import type { SkillInvoker } from '@cortex/protocol';

/** The title of a thread that was given none, until its first message gives it one. */
export const DEFAULT_TITLE = 'New Thread';

/** How much of its first message a thread's title takes. */
export const TITLE_LENGTH = 50;

/** What a thread's folder is called: an id, and nothing that leads elsewhere. */
export const THREAD_ID_PATTERN = /^[0-9a-f-]{36}$/;

/** Where the skills of the threads are, in the folder all threads work in: beside their folders, in none of them. */
export const SKILLS_ROOT = '.skills';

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

/** How long an agent has to end its turn once it is asked to stop, before the thread ends the agent itself. */
export const INTERRUPT_TIMEOUT_MS = 30_000;

/** What the clients are told of an agent that goes on without the session it had. */
export const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';

/** What the clients are told of an agent that was ended, as it did not end its turn in `INTERRUPT_TIMEOUT_MS`. */
export const STOP_TIMEOUT_MESSAGE = 'The agent did not stop in time, so it was ended. Your next message starts it again.';

/** What the clients are told of an agent that refused to stop. */
export const STOP_FAILED_MESSAGE = 'The agent could not be stopped';
