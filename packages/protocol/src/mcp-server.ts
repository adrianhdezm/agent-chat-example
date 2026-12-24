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

/** The names this computer has for itself. What goes to them never leaves it. */
const LOOPBACK_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;

/**
 * Where an MCP server is, written one way however it was typed: over HTTPS, as a token travels with each request, or over HTTP on
 * this computer alone. A user name or a password in it is refused: an address is shown, and is no place for a secret.
 */
export const mcpServerUrlSchema = z
  .union([z.url({ protocol: /^https$/, normalize: true }), z.url({ protocol: /^http$/, hostname: LOOPBACK_HOST, normalize: true })])
  .refine((url) => url.length <= 2000 && !url.includes('#') && !/^https?:\/\/[^/?]*@/.test(url));

/** A token as a header can carry it: visible ASCII with no space, so without the word `Bearer` before it. */
export const mcpServerTokenSchema = z
  .string()
  .trim()
  .max(8192)
  .regex(/^[\x21-\x7e]+$/);

const mcpServerFieldsSchema = z.strictObject({ name: mcpServerNameSchema, url: mcpServerUrlSchema });

/** The body of `POST /api/mcp-servers`. The token is sent this way only: nothing the server answers has it. */
export const newMcpServerSchema = mcpServerFieldsSchema.extend({
  /** What the server asks for as a bearer token; `null` for one that asks for none. */
  token: mcpServerTokenSchema.nullable()
});
export type NewMcpServer = z.infer<typeof newMcpServerSchema>;

/**
 * The body of `PATCH /api/mcp-servers/:id`: what changes. A `token` of `null` deletes the saved one. So does another `url` with no
 * `token` beside it: a token is for the address it was given for.
 */
export const mcpServerChangesSchema = newMcpServerSchema.partial();
export type McpServerChanges = z.infer<typeof mcpServerChangesSchema>;

/** A server that gives agents tools over the Model Context Protocol, by its address. */
export const mcpServerSchema = z.object({
  id: z.uuid(),
  ...mcpServerFieldsSchema.shape,
  /** Whether a token is saved for it that can still be read. The token itself is never told. */
  hasToken: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type McpServer = z.infer<typeof mcpServerSchema>;
