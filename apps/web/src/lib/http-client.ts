import { HttpError } from '~/lib/http-error';

/** Checks what a server answered, and gives it its type, as a zod schema does. */
interface Schema<T> {
  readonly parse: (body: unknown) => T;
}

/** Why the server refused, from its error body, which a proxy in between does not write. */
async function messageOf(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string' ? body.message : undefined;
  } catch {
    return undefined;
  }
}

async function send(method: string, url: string, body?: object): Promise<Response> {
  const content = body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(url, { method, ...content });
  if (!response.ok) {
    const message = await messageOf(response);
    throw new HttpError(response.status, message ?? `${method} ${url} answered ${String(response.status)}`);
  }
  return response;
}

async function read<T>(response: Response, schema: Schema<T>): Promise<T> {
  const body: unknown = await response.json();
  return schema.parse(body);
}

/** Requests in JSON. Each gives the answer as its schema reads it, or fails with an `HttpError` when the server refuses. */
export const httpClient = {
  async get<T>(url: string, schema: Schema<T>, query?: Readonly<Record<string, string>>): Promise<T> {
    const search = query ? `?${new URLSearchParams(query).toString()}` : '';
    const response = await send('GET', `${url}${search}`);
    return read(response, schema);
  },

  async post<T>(url: string, schema: Schema<T>, body?: object): Promise<T> {
    const response = await send('POST', url, body);
    return read(response, schema);
  },

  async patch<T>(url: string, schema: Schema<T>, body: object): Promise<T> {
    const response = await send('PATCH', url, body);
    return read(response, schema);
  },

  /** For what is answered with nothing. */
  async send(method: string, url: string, body?: object): Promise<void> {
    await send(method, url, body);
  },

  async delete(url: string): Promise<void> {
    await send('DELETE', url);
  }
};

/** What the services ask the server through. */
export type HttpClient = typeof httpClient;
