import type { HarnessId, ModelId } from '@cortex/protocol';

/** Where Codex logs in, when not at OpenAI. */
export interface CodexGatewayConfig {
  readonly baseUrl: string;
  readonly name: string;
}

/** What the harnesses are set up with. `config.ts` reads it from the environment, as it does all of the server's settings. */
export interface HarnessConfig {
  /**
   * Where each harness keeps its settings, its transcripts and, for Codex, its login. Folders of the app's own unless `.env` names
   * others, so that the Claude Code and the Codex set up on the machine stay out of the threads.
   */
  readonly harnessHome: Readonly<Record<HarnessId, string>>;
  readonly claude: { readonly hasCredentials: boolean; readonly defaultModel: ModelId<'claude'> | undefined };
  readonly codex: {
    /** The key Codex logs in with: its app server reads none from its environment. */
    readonly apiKey: string | undefined;
    readonly gateway: CodexGatewayConfig | undefined;
    readonly defaultModel: ModelId<'codex'> | undefined;
  };
  /** The harness new threads run on, when `.env` names one. */
  readonly defaultHarness: HarnessId | undefined;
}
