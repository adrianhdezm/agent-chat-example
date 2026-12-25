/** What a stand-in for a model answers: a text, in the pieces it is written in, a command for the agent to run, or a tool of an MCP server to use. */
export type Answer =
  | { readonly type: 'text'; readonly pieces: readonly string[]; readonly pauseMs: number }
  | { readonly type: 'command'; readonly command: string; readonly isLeftRunning: boolean }
  | { readonly type: 'call'; readonly server: string; readonly tool: string; readonly input: string };

/** The reply to a message with `slowly`, long enough to do something else meanwhile. */
export const SLOW_WORDS = Array.from({ length: 40 }, (_, index) => `word${String(index + 1)}`);

/**
 * What a request asks a model for: which one, and with what effort, when it names one; the skills it tells the model of; those
 * it gives the model what they say of, as a message called them; and the MCP servers whose tools it offers.
 */
export interface Asked {
  readonly model: string;
  readonly effort: string | undefined;
  readonly skills: readonly string[];
  readonly called: readonly string[];
  readonly servers: readonly string[];
}

const COMMAND = /^(run|leave running): (.+)$/;
/** A file that goes with a message, as the agent is told of it. */
const FILE = /^- (\/.+) \(.+, \d+ bytes\)$/gm;
const CALL = /^call: (\S+) (\S+)(?: (\{.+\}))?$/;

/** What a message that says one of these words is answered with. */
const FACTS: Readonly<Record<string, (asked: Asked) => string>> = {
  'which model': ({ model }) => model,
  'which effort': ({ effort }) => effort ?? 'none',
  'which skills': ({ skills }) => skills.join(' ') || 'none',
  'which call': ({ called }) => called.join(' ') || 'none',
  'which servers': ({ servers }) => servers.join(' ') || 'none'
};

/** What the last message asks the agent to do: to run a command, or to use a tool. */
function toolFor(last: string): Answer | undefined {
  const [, how, command] = COMMAND.exec(last) ?? [];
  if (command !== undefined) {
    return { type: 'command', command, isLeftRunning: how === 'leave running' };
  }
  if (last.startsWith('read the files')) {
    const files = [...last.matchAll(FILE)].map(([, file = '']) => `"${file}"`);
    return { type: 'command', command: `cat ${files.join(' ')} > read.txt`, isLeftRunning: false };
  }
  const [, server, tool, input = '{"text":"hello"}'] = CALL.exec(last) ?? [];
  return server === undefined || tool === undefined ? undefined : { type: 'call', server, tool, input };
}

/**
 * The answer to the last of the messages the model is given. `run: <command>` has the agent run it and wait for it, and
 * `leave running: <command>` go on while it runs; one that also says `slowly` has it write slowly after. `call: <server> <tool>`
 * has it use a tool of an MCP server, with the input that may follow as JSON. `read the files` has it put what is in the files that
 * go with the message, one after the other, in `read.txt`. Any other is said back with its number, which tells whether the agent
 * still knows the ones before; one that says `which model` is answered with the name of the model that was asked, one that says
 * `which effort` with the effort it was asked for, or `none`, one that says `which skills` with the names of the skills it was told
 * of, or `none`, one that says `which call` with the names of the skills it was given to follow, and one that says `which servers`
 * with those of the MCP servers it was offered.
 */
export function answerTo(messages: readonly string[], hasUsedTool: boolean, asked: Asked): Answer {
  const last = messages.at(-1) ?? '';
  const tool = hasUsedTool ? undefined : toolFor(last);
  if (tool !== undefined) {
    return tool;
  }
  if (last.includes('slowly')) {
    return { type: 'text', pieces: SLOW_WORDS.map((word) => `${word} `), pauseMs: 75 };
  }
  if (hasUsedTool) {
    return { type: 'text', pieces: ['The command ', 'is done.'], pauseMs: 0 };
  }
  const said = Object.entries(FACTS).flatMap(([words, fact]) => (last.includes(words) ? [fact(asked)] : []));
  return { type: 'text', pieces: [`Answer ${String(messages.length)}: `, said.length === 0 ? last : said.join(' ')], pauseMs: 0 };
}
