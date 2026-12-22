/** Thrown by DAOs when a row they need is missing. HTTP handlers map it to a 404; DAOs stay transport-agnostic. */
export class NotFoundError extends Error {
  readonly resource: string;
  readonly id: string;

  constructor(resource: string, id: string) {
    super(`${resource} not found: ${id}`);
    this.name = 'NotFoundError';
    this.resource = resource;
    this.id = id;
  }
}
