import { AppError } from './app.error.ts';

/** Thrown when what is asked for goes against what there is, with a message for whoever asked. */
export class ConflictError extends AppError {
  readonly kind = 'conflict';

  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}
