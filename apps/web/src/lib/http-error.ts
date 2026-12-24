/** A server's answer to a request it refused or failed, with what its error body says. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Why a request failed, in words for the user: the server's own when it refused, and `otherwise` when it could not answer. */
export function reasonOf(err: unknown, otherwise: string): string {
  return err instanceof HttpError && err.status < 500 ? err.message : otherwise;
}
