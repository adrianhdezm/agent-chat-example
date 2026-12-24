import type { McpServerRequest } from '@cortex/protocol';

/** A request as it is really sent, with its secrets in it: never to be shown or logged. */
export interface FilledRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  /** Each secret in it, as it is and as it is in the address. */
  readonly secrets: readonly string[];
}

/** What an agent's request may say to an MCP server, by the protocol. `mcp-` starts the protocol's own headers. */
const RELAYED_HEADER = /^(?:accept|content-type|content-length|last-event-id|mcp-.+)$/;

/** What an MCP server's answer may say to the agent: what it logs in with, or where to do so, is not for it. */
const ANSWER_HEADER = /^(?:content-type|cache-control|retry-after|mcp-.+)$/;

/** The headers of a request or an answer that go on, one value each. */
export function passedOn(headers: Readonly<Record<string, string | readonly string[] | undefined>>, to: 'server' | 'agent') {
  const allowed = to === 'server' ? RELAYED_HEADER : ANSWER_HEADER;
  return Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => allowed.test(entry[0]) && typeof entry[1] === 'string')
  );
}

/** Puts the tokens in the address, each encoded as a part of one, and in the headers; `null` when one of them cannot be read. */
export function fillRequest(
  { url, headers }: McpServerRequest,
  tokenIds: readonly string[],
  valueOf: (tokenId: string) => string | null
): FilledRequest | null {
  const values = new Map<string, string>();
  for (const id of tokenIds) {
    const value = valueOf(id);
    if (value === null) {
      return null;
    }
    values.set(id, value);
  }
  const filledUrl = [...values].reduce((address, [id, value]) => address.replaceAll(`{${id}}`, () => encodeURIComponent(value)), url);
  const filledHeaders = headers.map(({ name, text, tokenId }): [string, string] => {
    const parts = [text, tokenId === null ? '' : (values.get(tokenId) ?? '')];
    return [name.toLowerCase(), parts.filter((part) => part !== '').join(' ')];
  });
  // The longest first, so that one that is a part of another leaves nothing of it.
  const secrets = [...values.values()].flatMap((value) => [value, encodeURIComponent(value)]).sort((a, b) => b.length - a.length);
  return { url: filledUrl, headers: Object.fromEntries(filledHeaders), secrets };
}

/** A text without the secrets in it, as an answer that says which address was asked. */
export function withoutSecrets(text: string, secrets: readonly string[]): string {
  return secrets.reduce((rest, secret) => rest.replaceAll(secret, '[token]'), text);
}
