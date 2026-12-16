/** Thrown when what is asked for goes against what there is, with a message for whoever asked. HTTP handlers map it to a 409. */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}
