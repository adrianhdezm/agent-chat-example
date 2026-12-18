/** Codex's app server ended while it was in use; `stderr` is the end of what it wrote there. */
export class CodexExitError extends Error {
  readonly stderr: string;

  constructor(detail: string, stderr: string) {
    super(`Codex ended with ${detail}`);
    this.name = 'CodexExitError';
    this.stderr = stderr;
  }
}
