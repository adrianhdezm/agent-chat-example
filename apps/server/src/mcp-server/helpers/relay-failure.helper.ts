/** What there is to tell a failure by: an answer to a message of the agent's. */
export interface RelayedAnswer {
  readonly status: number;
  readonly contentType: string;
  /** Whether the message was of a session the server knows, which it can forget. */
  readonly isInSession: boolean;
  /** What an answer that is no success says. */
  readonly text: string;
}

/**
 * Whether a server refuses what it was logged in with. Some answer a login they cannot read with a 400, which is also how the
 * protocol says no to a message: that one is for the agent.
 */
function isLoginRefused(status: number, text: string): boolean {
  const isUnread = status === 400 && !text.includes('"jsonrpc"') && /authoriz|credential|api[ _-]?key/i.test(text);
  return status === 401 || status === 403 || isUnread;
}

/**
 * What is wrong with an MCP server that answered so, for whoever set it up; nothing for an answer of the protocol, which can also say
 * no: that is between the server and the agent.
 */
export function relayFailure(name: string, { status, contentType, isInSession, text }: RelayedAnswer): string | undefined {
  if (status >= 300 && status < 400) {
    return `${name} has moved to another address, which is not followed. Enter the address it has now under MCP servers.`;
  }
  if (isLoginRefused(status, text)) {
    return `${name} refused the request (${String(status)}). Check its headers and their tokens under MCP servers.`;
  }
  if (status >= 500) {
    return `${name} failed (${String(status)}). The agent goes on without it for now.`;
  }
  const isProtocol = /^(?:application\/json|text\/event-stream)/i.test(contentType);
  if ((status === 200 && !isProtocol) || (status === 404 && !isInSession && !text.includes('"jsonrpc"'))) {
    return `${name} did not answer as an MCP server does (${String(status)}). Check its address under MCP servers.`;
  }
  return undefined;
}
