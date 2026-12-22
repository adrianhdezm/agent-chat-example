/** A shell asked to run a command, as Codex starts each of its own. */
const SHELL = /^(?:\/\S+\/)?(?:ba|z)?sh -l?c /;

/** A part of a shell word: in double quotes, in single quotes, an escaped character, or as it is. */
const PART = /"((?:[^"\\]|\\[\s\S])*)"|'([^']*)'|\\([\s\S])|([^\s"'\\]+)/y;

/** The command a shell was asked to run, without the shell and its quoting; any other command as it is. */
export function withoutShell(command: string): string {
  const shell = SHELL.exec(command);
  if (!shell) {
    return command;
  }
  // What the shell was given is one word, read as the shell reads it. More than one word, or none that ends, is no such command.
  const source = command.slice(shell[0].length);
  PART.lastIndex = 0;
  let asked = '';
  while (PART.lastIndex < source.length) {
    const part = PART.exec(source);
    if (!part) {
      return command;
    }
    const [, inDouble, inSingle, escaped, plain] = part;
    // In double quotes a backslash only escapes these.
    asked += inDouble?.replace(/\\([$`"\\\n])/g, '$1') ?? inSingle ?? escaped ?? plain ?? '';
  }
  return asked === '' ? command : asked;
}
