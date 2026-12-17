/** Thrown when an environment or a working copy could not be set up, with what went wrong for whoever asked for it. */
export class SetupError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SetupError';
  }
}
