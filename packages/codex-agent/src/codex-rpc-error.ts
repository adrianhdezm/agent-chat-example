/** An error Codex's app server answered a request with. */
export class CodexRpcError extends Error {
  /** The JSON-RPC code, such as -32600 for a request it cannot carry out. */
  readonly code: number;
  /** The method of the request. */
  readonly method: string;

  constructor(method: string, code: number, message: string) {
    super(`${method}: ${message} (code ${String(code)})`);
    this.name = 'CodexRpcError';
    this.method = method;
    this.code = code;
  }
}
