import { HttpError } from '~/lib/http-error';

/** Checks what a server answered, and gives it its type, as a zod schema does. */
interface Schema<T> {
  readonly parse: (body: unknown) => T;
}

/** Requests to one server, in JSON. Each gives the answer as its schema reads it, or fails with an `HttpError` when it is refused. */
export interface HttpClient {
  readonly get: <T>(path: string, schema: Schema<T>, query?: Readonly<Record<string, string>>) => Promise<T>;
  readonly post: <T>(path: string, schema: Schema<T>, body?: object) => Promise<T>;
  readonly patch: <T>(path: string, schema: Schema<T>, body: object) => Promise<T>;
  readonly delete: (path: string) => Promise<void>;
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

/** A client for the server at `baseUrl`, which each path is added to. */
export function createHttpClient(baseUrl: string): HttpClient {
  const send = async (method: string, path: string, body?: object): Promise<Response> => {
    const url = `${baseUrl}${path}`;
    const content = body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    const response = await fetch(url, { method, ...content });
    if (!response.ok) {
      const message = await messageOf(response);
      throw new HttpError(response.status, message ?? `${method} ${url} answered ${String(response.status)}`);
    }
    return response;
  };

  const read = async <T>(response: Response, schema: Schema<T>): Promise<T> => {
    const body: unknown = await response.json();
    return schema.parse(body);
  };

  return {
    get: async (path, schema, query) => {
      const search = query ? `?${new URLSearchParams(query).toString()}` : '';
      const response = await send('GET', `${path}${search}`);
      return read(response, schema);
    },
    post: async (path, schema, body) => {
      const response = await send('POST', path, body);
      return read(response, schema);
    },
    patch: async (path, schema, body) => {
      const response = await send('PATCH', path, body);
      return read(response, schema);
    },
    delete: async (path) => {
      await send('DELETE', path);
    }
  };
}
