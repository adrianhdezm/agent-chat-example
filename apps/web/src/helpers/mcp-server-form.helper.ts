import {
  MAX_MCP_SERVER_HEADERS,
  MAX_MCP_SERVER_NAME_LENGTH,
  type McpServer,
  type McpServerHeader,
  type NewMcpServer,
  hasSecretParameter,
  mcpServerUrlSchema,
  newMcpServerSchema
} from '@cortex/protocol';

/** An MCP server as the form shows it. */
export interface McpServerFieldValues {
  readonly name: string;
  readonly url: string;
  readonly headers: readonly McpServerHeader[];
}

/** What the form starts from: an MCP server, or an empty one. */
export function fieldsOf(server: McpServer | undefined): McpServerFieldValues {
  return { name: server?.name ?? '', url: server?.url ?? '', headers: server?.headers ?? [] };
}

/** Whether the form has the server at another address than it is saved with, once it has one that can be saved. */
export function isMoved(server: McpServer, { url }: Pick<McpServerFieldValues, 'url'>): boolean {
  const next = mcpServerUrlSchema.safeParse(url);
  return next.success && next.data !== server.url;
}

/** What another header starts as: the one most servers ask for, unless the form has it. */
export function nextHeader(headers: readonly McpServerHeader[]): McpServerHeader {
  const hasAuthorization = headers.some(({ name }) => name.trim().toLowerCase() === 'authorization');
  return hasAuthorization ? { name: '', text: '', tokenId: null } : { name: 'Authorization', text: 'Bearer', tokenId: null };
}

const NAME_ERROR = `Name the server in lowercase letters, digits and single hyphens, as issue-tracker, in up to ${String(MAX_MCP_SERVER_NAME_LENGTH)} characters.`;
const URL_ERROR =
  'Give the whole address, as https://example.com/mcp, with no user name or password in it. Only a server on this computer can have one that starts with http://.';
const URL_SECRET_ERROR =
  'This address has a key in it, which would be saved and shown as it is. Save the key as a token, and write the name of that in its place, as ?api_key={github-work}.';

/** Why the address cannot be saved. By now it has the ids of the tokens it names, so what is still a name is no token's. */
function urlError(url: string): string {
  const [, unknown] = /\{([^{}]*)\}/.exec(url.replace(/\{[0-9a-f-]{36}\}/g, '')) ?? [];
  if (unknown !== undefined) {
    return `There is no token named "${unknown}". Make it under Tokens first, or take it out of the address.`;
  }
  if (/^[^/]*\/\/[^/?]*\{/.test(url)) {
    return 'A token can be in the path or the parameters of an address, and not in the name of the computer it leads to.';
  }
  return hasSecretParameter(url) ? URL_SECRET_ERROR : URL_ERROR;
}

/** Why the headers cannot be saved, by where in them the mistake is: a place and a part of the header there, or the whole list. */
function headersError({ headers }: McpServerFieldValues, [index, part]: readonly PropertyKey[]): string {
  if (typeof index !== 'number') {
    return headers.length > MAX_MCP_SERVER_HEADERS
      ? `A server can have up to ${String(MAX_MCP_SERVER_HEADERS)} headers.`
      : 'No two headers can have the same name.';
  }
  const { name = '', text = '' } = headers[index] ?? {};
  if (name.trim() === '') {
    return `Name header ${String(index + 1)}, as Authorization, or remove it.`;
  }
  if (part === 'name') {
    return `"${name}" is not a header you can set. A name has letters, digits and hyphens, as X-Api-Key, and some are Cortex's own to send.`;
  }
  if (part === 'tokenId') {
    return `Pick a token for ${name}, so that its key is kept encrypted. Text is saved and shown as it is.`;
  }
  return text.trim() === ''
    ? `Give ${name} a text or a token, or remove it.`
    : `The text of ${name} is too long, or has a character no header can have.`;
}

/** The MCP server the form describes, or why it is none. */
export function readFields(fields: McpServerFieldValues): NewMcpServer | string {
  const parsed = newMcpServerSchema.safeParse(fields);
  if (parsed.success) {
    return parsed.data;
  }
  const [field, ...rest] = parsed.error.issues[0]?.path ?? [];
  switch (field) {
    case 'name':
      return NAME_ERROR;
    case 'url':
      return urlError(fields.url);
    case 'headers':
      return headersError(fields, rest);
    default:
      return 'This MCP server cannot be saved.';
  }
}
