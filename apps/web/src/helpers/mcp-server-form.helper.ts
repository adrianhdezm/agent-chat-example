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

import { t } from '~/i18n/i18n';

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

/** Why the address cannot be saved. By now it has the ids of the tokens it names, so what is still a name is no token's. */
function urlError(url: string): string {
  const [, unknown] = /\{([^{}]*)\}/.exec(url.replace(/\{[0-9a-f-]{36}\}/g, '')) ?? [];
  if (unknown !== undefined) {
    return t('mcp.urlTokenError', { name: unknown });
  }
  if (/^[^/]*\/\/[^/?]*\{/.test(url)) {
    return t('mcp.urlHostError');
  }
  return hasSecretParameter(url) ? t('mcp.urlSecretError') : t('mcp.urlError');
}

/** Why the headers cannot be saved, by where in them the mistake is: a place and a part of the header there, or the whole list. */
function headersError({ headers }: McpServerFieldValues, [index, part]: readonly PropertyKey[]): string {
  if (typeof index !== 'number') {
    return headers.length > MAX_MCP_SERVER_HEADERS ? t('mcp.headersError', { limit: MAX_MCP_SERVER_HEADERS }) : t('mcp.sameHeaderError');
  }
  const { name = '', text = '' } = headers[index] ?? {};
  if (name.trim() === '') {
    return t('mcp.headerUnnamedError', { number: index + 1 });
  }
  if (part === 'name') {
    return t('mcp.headerNameError', { name });
  }
  if (part === 'tokenId') {
    return t('mcp.headerTokenError', { name });
  }
  return t(text.trim() === '' ? 'mcp.headerEmptyError' : 'mcp.headerTextError', { name });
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
      return t('mcp.nameError', { limit: MAX_MCP_SERVER_NAME_LENGTH });
    case 'url':
      return urlError(fields.url);
    case 'headers':
      return headersError(fields, rest);
    default:
      return t('mcp.otherError');
  }
}
