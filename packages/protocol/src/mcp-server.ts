import { z } from 'zod';

export const MAX_MCP_SERVER_NAME_LENGTH = 32;

/**
 * An MCP server's name: lowercase letters, digits and single hyphens, none of them at either end. An agent's tools of the server are
 * named with it, and both harnesses take such a name as it is.
 */
export const mcpServerNameSchema = z
  .string()
  .trim()
  .max(MAX_MCP_SERVER_NAME_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** The names that secrets go by, in a header or an address. `keyword` and `max_tokens` are none of them. */
const SECRET_NAME =
  /authoriz|bearer|cookie|credential|jwt|key(?!word|s?board)|pass(?:code|phrase|word)|secret|session|signature|token(?!s|iz)|(?:^|[-_])(?:auth|pat|pwd|sig)(?:$|[-_])/i;

/** Whether what a header says is a secret, by its name: then it has to include a token, as its own text is shown. */
export function isSecretHeader(name: string): boolean {
  return SECRET_NAME.test(name);
}

/** Whether an address has a secret in it, by the names of its parameters, as `?api_key=`: it is shown, so no token can be there. */
export function hasSecretParameter(url: string): boolean {
  const [, query = ''] = url.split('?', 2);
  return query.split('&').some((parameter) => SECRET_NAME.test(parameter.split('=', 1)[0] ?? ''));
}

/** The names this computer has for itself. What goes to them never leaves it. */
const LOOPBACK_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;

/**
 * Where an MCP server is, written one way however it was typed: over HTTPS, as a token can travel with each request, or over HTTP on
 * this computer alone. A user name, a password or a key in it is refused: an address is shown, and is no place for a secret.
 */
export const mcpServerUrlSchema = z
  .union([z.url({ protocol: /^https$/, normalize: true }), z.url({ protocol: /^http$/, hostname: LOOPBACK_HOST, normalize: true })])
  .refine((url) => url.length <= 2000 && !url.includes('#') && !/^https?:\/\/[^/?]*@/.test(url) && !hasSecretParameter(url));

/** The most headers an MCP server may have. */
export const MAX_MCP_SERVER_HEADERS = 10;

/** What belongs to a request itself, or to the protocol: whoever sends the request says these. `mcp-` starts the protocol's own. */
const RESERVED_HEADER =
  /^(?:accept|accept-encoding|connection|content-encoding|content-length|content-type|expect|host|keep-alive|last-event-id|te|trailer|transfer-encoding|upgrade|proxy-.*|mcp-.*)$/i;

/** The name of a header, as HTTP has one. In which case it is written makes no difference. */
export const mcpServerHeaderNameSchema = z
  .string()
  .trim()
  .max(100)
  .regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/)
  .refine((name) => !RESERVED_HEADER.test(name));

/**
 * A header an MCP server is sent with each request. It says its text, then its token when it includes one, with a space between the
 * two, as `Bearer` and the token of that id. The text is shown to whoever looks at the server; the token only by its name.
 */
export const mcpServerHeaderSchema = z
  .strictObject({
    name: mcpServerHeaderNameSchema,
    /** Visible ASCII, on one line. */
    text: z
      .string()
      .trim()
      .max(2000)
      .regex(/^[\x20-\x7e]*$/),
    tokenId: z.uuid().nullable()
  })
  .refine(({ text, tokenId }) => text !== '' || tokenId !== null, { path: ['text'], error: 'A header says something' })
  .refine(({ name, tokenId }) => tokenId !== null || !isSecretHeader(name), { path: ['tokenId'], error: 'This header takes a token' });
export type McpServerHeader = z.infer<typeof mcpServerHeaderSchema>;

/** The body of `POST /api/mcp-servers`. */
export const newMcpServerSchema = z.strictObject({
  name: mcpServerNameSchema,
  url: mcpServerUrlSchema,
  /** No two have the same name, in any case. */
  headers: z
    .array(mcpServerHeaderSchema)
    .max(MAX_MCP_SERVER_HEADERS)
    .refine((headers) => new Set(headers.map(({ name }) => name.toLowerCase())).size === headers.length, {
      error: 'No two headers can have the same name'
    })
});
export type NewMcpServer = z.infer<typeof newMcpServerSchema>;

/**
 * The body of `PATCH /api/mcp-servers/:id`: what changes. With another `url` and no `headers` beside it, the headers that include a
 * token are taken out: a token goes to another address only when that is asked for.
 */
export const mcpServerChangesSchema = newMcpServerSchema.partial();
export type McpServerChanges = z.infer<typeof mcpServerChangesSchema>;

/** A server that gives agents tools over the Model Context Protocol, by its address. */
export const mcpServerSchema = z.object({
  id: z.uuid(),
  ...newMcpServerSchema.shape,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type McpServer = z.infer<typeof mcpServerSchema>;
