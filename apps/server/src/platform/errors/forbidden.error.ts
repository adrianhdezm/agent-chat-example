import { AppError } from './app.error.ts';

/** Thrown when whoever asks may not have what is asked for, with a message for them. */
export class ForbiddenError extends AppError {
  readonly kind = 'forbidden';

  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenError';
  }
}
