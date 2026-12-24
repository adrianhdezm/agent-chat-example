import { AppError } from './app.error.ts';

/** Thrown when something outside the server, which has to be asked, does not answer as it should, with a message for whoever asked. */
export class UnreachableError extends AppError {
  readonly kind = 'unreachable';

  constructor(message: string) {
    super(message);
    this.name = 'UnreachableError';
  }
}
