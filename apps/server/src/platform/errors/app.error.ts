/** What went wrong, in words no transport owns. Each transport's filter says how it answers one. */
export type ErrorKind = 'not_found' | 'conflict' | 'forbidden' | 'unreachable';

/**
 * What a service or a DAO throws to refuse. It says what kind of refusal it is and what the client that caused it may be told, so
 * that a filter needs to know no class but this one. Anything else that is thrown is a fault, and tells a client nothing.
 */
export abstract class AppError extends Error {
  abstract readonly kind: ErrorKind;
  /** What the client may be told, which can be less than the message: that is for the log. */
  readonly clientMessage: string;

  constructor(message: string, clientMessage = message) {
    super(message);
    this.clientMessage = clientMessage;
  }
}
