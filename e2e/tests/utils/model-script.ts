/** What a stand-in for a model answers: a text, in the pieces it is written in, or a command for the agent to run. */
export type Answer =
  | { readonly type: 'text'; readonly pieces: readonly string[]; readonly pauseMs: number }
  | { readonly type: 'command'; readonly command: string; readonly isLeftRunning: boolean };

/** The reply to a message with `slowly`, long enough to do something else meanwhile. */
export const SLOW_WORDS = Array.from({ length: 40 }, (_, index) => `word${String(index + 1)}`);

/**
 * What a request asks a model for: which one, and with what effort, when it names one; the skills it tells the model of; and those
 * it gives the model what they say of, as a message called them.
 */
export interface Asked {
  readonly model: string;
  readonly effort: string | undefined;
  readonly skills: readonly string[];
  readonly called: readonly string[];
}

const COMMAND = /^(run|leave running): (.+)$/;

/**
 * The answer to the last of the messages the model is given. `run: <command>` has the agent run it and wait for it, and
 * `leave running: <command>` go on while it runs; one that also says `slowly` has it write slowly after. Any other is said back with its number, which tells whether the agent still knows
 * the ones before; one that says `which model` is answered with the name of the model that was asked, one that says `which effort`
 * with the effort it was asked for, or `none`, one that says `which skills` with the names of the skills it was told of, or `none`,
 * and one that says `which call` with the names of the skills it was given to follow.
 */
export function answerTo(messages: readonly string[], hasRunCommand: boolean, { model, effort, skills, called }: Asked): Answer {
  const last = messages.at(-1) ?? '';
  const slowly: Answer = { type: 'text', pieces: SLOW_WORDS.map((word) => `${word} `), pauseMs: 75 };
  if (hasRunCommand) {
    return last.includes('slowly') ? slowly : { type: 'text', pieces: ['The command ', 'is done.'], pauseMs: 0 };
  }
  const [, how, command] = COMMAND.exec(last) ?? [];
  if (command !== undefined) {
    return { type: 'command', command, isLeftRunning: how === 'leave running' };
  }
  if (last.includes('slowly')) {
    return slowly;
  }
  const said = [
    ...(last.includes('which model') ? [model] : []),
    ...(last.includes('which effort') ? [effort ?? 'none'] : []),
    ...(last.includes('which skills') ? [skills.join(' ') || 'none'] : []),
    ...(last.includes('which call') ? [called.join(' ') || 'none'] : [])
  ];
  return { type: 'text', pieces: [`Answer ${String(messages.length)}: `, said.length === 0 ? last : said.join(' ')], pauseMs: 0 };
}
