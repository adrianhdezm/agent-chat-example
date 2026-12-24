import {
  MAX_MCP_SERVER_NAME_LENGTH,
  type McpServer,
  type McpServerChanges,
  type NewMcpServer,
  mcpServerUrlSchema,
  newMcpServerSchema
} from '@cortex/protocol';

/** An MCP server as the form shows it. */
export interface McpServerFieldValues {
  readonly name: string;
  readonly url: string;
  /** A token to be saved, or nothing. The saved one never comes here. */
  readonly token: string;
  /** Whether the saved token is to be deleted. */
  readonly isTokenRemoved: boolean;
}

/** What the form starts from: an MCP server, or an empty one. */
export function fieldsOf(server: McpServer | undefined): McpServerFieldValues {
  return { name: server?.name ?? '', url: server?.url ?? '', token: '', isTokenRemoved: false };
}

/** Whether the form has the server somewhere else than it is, where its saved token does not go with it. */
export function isMoved(server: McpServer, { url }: Pick<McpServerFieldValues, 'url'>): boolean {
  return mcpServerUrlSchema.safeParse(url).data !== server.url;
}

/** Why an MCP server is none, by the field that is wrong. */
const FIELD_ERROR: Record<keyof NewMcpServer, string> = {
  name: `Name the server in lowercase letters, digits and single hyphens, as issue-tracker, in up to ${String(MAX_MCP_SERVER_NAME_LENGTH)} characters.`,
  url: 'Give the whole address, as https://example.com/mcp, with no user name or password in it. Only a server on this computer can have one that starts with http://.',
  token: 'Paste the token alone, without spaces or the word Bearer.'
};

/** The MCP server the form describes, with `null` for no token, or why it is none. */
export function readFields({ name, url, token }: McpServerFieldValues): NewMcpServer | string {
  const parsed = newMcpServerSchema.safeParse({ name, url, token: token.trim() === '' ? null : token });
  if (parsed.success) {
    return parsed.data;
  }
  const field = newMcpServerSchema.keyof().safeParse(parsed.error.issues[0]?.path[0]);
  return field.success ? FIELD_ERROR[field.data] : 'This MCP server cannot be saved.';
}

/** What the form changes of a saved MCP server: with no token in it the saved one is left alone, unless it is to be deleted. */
export function changesOf({ token, ...server }: NewMcpServer, { isTokenRemoved }: McpServerFieldValues): McpServerChanges {
  return token === null && !isTokenRemoved ? server : { ...server, token };
}
