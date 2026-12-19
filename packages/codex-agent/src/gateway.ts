import type { CodexConfigObject } from './config.ts';

/** A server other than OpenAI's that speaks its Responses API, such as a local LLM proxy. */
export interface CodexGateway {
  /** Its address. */
  readonly baseUrl: string;
  /** What Codex calls it, as in its errors. */
  readonly name: string;
}

/** The id of the provider of a gateway, as Codex records it with each thread: another id would keep earlier threads from continuing. */
const GATEWAY_PROVIDER = 'gateway';

/**
 * The provider a thread runs on, to name when it is started and resumed: without it Codex resumes a thread on the provider it was made
 * with, whatever its settings name now.
 */
export function providerOf(gateway: CodexGateway | undefined): string {
  return gateway === undefined ? 'openai' : GATEWAY_PROVIDER;
}

/** A provider of its own for a gateway. Codex's built-in one only takes another address, and tries websockets, which many do not offer. */
export function gatewayConfig({ baseUrl, name }: CodexGateway): CodexConfigObject {
  return {
    model_provider: GATEWAY_PROVIDER,
    model_providers: {
      [GATEWAY_PROVIDER]: { name, base_url: baseUrl, wire_api: 'responses', requires_openai_auth: true, supports_websockets: false }
    }
  };
}
