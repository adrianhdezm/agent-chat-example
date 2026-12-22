import { AppError } from './app.error.ts';

/** Thrown when what is asked for is not there, as by a DAO that misses a row. The client is told what is missing, and not its id. */
export class NotFoundError extends AppError {
  readonly kind = 'not_found';
  readonly resource: string;
  readonly id: string;

  constructor(resource: string, id: string) {
    super(`${resource} not found: ${id}`, `${resource} not found`);
    this.name = 'NotFoundError';
    this.resource = resource;
    this.id = id;
  }
}
