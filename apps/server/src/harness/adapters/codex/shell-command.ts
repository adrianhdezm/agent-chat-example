/** A shell asked to run a command, as Codex starts each of its own. */
const SHELL = /^(?:\/\S+\/)?(?:ba|z)?sh -l?c /;

/** A part of a shell word: in double quotes, in single quotes, an escaped character, or as it is. */
const PART = /"((?:[^"\\]|\\[\s\S])*)"|'([^']*)'|\\([\s\S])|([^\s"'\\]+)/y;

/** The text of a shell word, as the shell reads it; null when it is more than one word, or none that ends. */
function readWord(source: string): string | null {
  PART.lastIndex = 0;
  let word = '';
  while (PART.lastIndex < source.length) {
    const part = PART.exec(source);
    if (!part) {
      return null;
    }
    const [, inDouble, inSingle, escaped, plain] = part;
    // In double quotes a backslash only escapes these.
    word += inDouble?.replace(/\\([$`"\\\n])/g, '$1') ?? inSingle ?? escaped ?? plain ?? '';
  }
  return word;
}

/** The command a shell was asked to run, without the shell and its quoting; any other command as it is. */
export function withoutShell(command: string): string {
  const shell = SHELL.exec(command);
  const asked = shell && readWord(command.slice(shell[0].length));
  return asked === null || asked === '' ? command : asked;
}
