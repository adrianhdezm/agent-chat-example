export interface ScriptRun {
  readonly script: string;
  readonly cwd: string;
  readonly variables: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal | undefined;
}

/** Runs the setup scripts of environments. */
export interface ScriptRunner {
  /** Whether the script succeeded, and the end of what it wrote. One that is stopped, or takes too long, did not. */
  run(options: ScriptRun): Promise<{ readonly isOk: boolean; readonly output: string }>;
}
