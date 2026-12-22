import { ConflictError } from './conflict.error.ts';
import { NotFoundError } from './not-found.error.ts';

/**
 * What an error may tell the client that caused it: why a service refused, and nothing for anything else, which is not the client's to
 * know. The HTTP filter and the socket's both answer with it, so that a refusal reads the same over either.
 */
export function clientMessageOf(err: unknown): string | undefined {
  if (err instanceof NotFoundError) {
    return `${err.resource} not found`;
  }
  return err instanceof ConflictError ? err.message : undefined;
}
