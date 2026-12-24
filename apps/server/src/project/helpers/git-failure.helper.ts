/** Why git or `gh` failed, in a line that a client may be told: from what it wrote, without a login that an address in it has. */
export function failureOf(stderr: string): string {
  const lines = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const index = lines.findIndex((line) => /^(?:fatal|error): /.test(line));
  // Of a connection that failed git says only that, after what the program that made it said.
  const isAfterCause = index > 0 && lines[index]?.includes('Could not read from remote repository') === true;
  const said = lines[isAfterCause ? index - 1 : index] ?? lines.at(-1) ?? 'it did not say why';
  return said.replace(/^(?:fatal|error): /, '').replaceAll(/:\/\/[^@/\s]+@/g, '://');
}
