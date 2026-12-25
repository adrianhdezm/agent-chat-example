import { afterEach, describe, expect, it, vi } from 'vitest';

import { httpClient } from '~/lib/http-client';
import { HttpError } from '~/lib/http-error';

const nameSchema = {
  parse: (body: unknown): string => {
    if (typeof body === 'object' && body !== null && 'name' in body && typeof body.name === 'string') {
      return body.name;
    }
    throw new Error('No name');
  }
};

/** Has the server give one answer, and keeps what it was asked. */
function stubFetch(response: Response) {
  const fetch = vi.fn<typeof window.fetch>(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

describe('http-client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the answer as its schema reads it', async () => {
    const fetch = stubFetch(Response.json({ name: 'Plans' }));

    const name = await httpClient.get('/api/things/1', nameSchema);

    expect(name).toBe('Plans');
    expect(fetch).toHaveBeenCalledWith('/api/things/1', { method: 'GET' });
  });

  it('fails when the answer is not what the schema expects', async () => {
    stubFetch(Response.json({ title: 'Plans' }));

    await expect(httpClient.get('/api/things/1', nameSchema)).rejects.toThrow('No name');
  });

  it('asks with a query, whatever is in it', async () => {
    const fetch = stubFetch(Response.json({ name: 'Plans' }));

    await httpClient.get('/api/things', nameSchema, { host: 'git.example.com:8443', search: 'a & b' });

    expect(fetch.mock.calls[0]?.[0]).toBe('/api/things?host=git.example.com%3A8443&search=a+%26+b');
  });

  it.each(['post', 'patch'] as const)('sends a body as JSON with %s', async (method) => {
    const fetch = stubFetch(Response.json({ name: 'Plans' }));

    await httpClient[method]('/api/things', nameSchema, { name: 'Plans' });

    expect(fetch).toHaveBeenCalledWith('/api/things', {
      method: method.toUpperCase(),
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"Plans"}'
    });
  });

  it('uploads a file as it is, as the whole body', async () => {
    const fetch = stubFetch(Response.json({ name: 'Plans' }));
    const file = new File(['hello'], 'my plan.txt', { type: 'text/plain' });
    const { signal } = new AbortController();

    await httpClient.upload('/api/things', nameSchema, { file, query: { name: file.name }, signal });

    expect(fetch).toHaveBeenCalledWith('/api/things?name=my+plan.txt', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: file,
      signal
    });
  });

  it('deletes without reading an answer, as there is none', async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));

    await httpClient.delete('/api/things/1');

    expect(fetch).toHaveBeenCalledWith('/api/things/1', { method: 'DELETE' });
  });

  it.each([
    ['why the server refused', Response.json({ message: 'It is in use' }, { status: 409 }), 409, 'It is in use'],
    ['what was asked when the body does not say why', Response.json({}, { status: 500 }), 500, 'DELETE /api/things/1 answered 500'],
    ['what was asked when a proxy answered', new Response('<html>', { status: 502 }), 502, 'DELETE /api/things/1 answered 502']
  ])('fails with %s', async (_case, response, status, message) => {
    stubFetch(response);

    const failure = httpClient.delete('/api/things/1');

    await expect(failure).rejects.toBeInstanceOf(HttpError);
    await expect(failure).rejects.toMatchObject({ status, message });
  });
});
