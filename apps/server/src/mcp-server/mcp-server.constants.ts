/** Where the relay is on this server: the id of an MCP server follows. */
export const RELAY_PATH = '/mcp';

/** How long an MCP server may take to be reached. How long it then takes to answer is up to it. */
export const CONNECT_TIMEOUT_MS = 10_000;

/** The most that is read of an answer that says something went wrong. */
export const MAX_ERROR_BYTES = 64 * 1024;

/** What a session is told of an MCP server its agent has not, or no longer, and of a pass that is none. */
export const NO_ACCESS_MESSAGE = 'This agent does not have this MCP server, or no longer has it.';
