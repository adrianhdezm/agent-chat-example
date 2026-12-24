/** Why git or `gh` failed, in a line that a client may be told: from what it wrote, without a login that an address in it has. */
export function failureOf(stderr: string): string {
  const lines = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const said = lines.find((line) => /^(?:fatal|error): /.test(line)) ?? lines.at(-1) ?? 'it did not say why';
  return said.replace(/^(?:fatal|error): /, '').replaceAll(/:\/\/[^@/\s]+@/g, '://');
}
