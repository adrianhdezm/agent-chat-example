import { afterEach, describe, expect, it, vi } from 'vitest';

import { createHttpClient } from '~/lib/http-client';
import { HttpError } from '~/lib/http-error';

const nameSchema = {
  parse: (body: unknown): string => {
    if (typeof body === 'object' && body !== null && 'name' in body && typeof body.name === 'string') {
      return body.name;
    }
    throw new Error('No name');
  }
};

/** A client whose server gives one answer, and what it was asked. */
function setUp(response: Response) {
  const fetch = vi.fn<typeof window.fetch>(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetch);
  return { client: createHttpClient('/api'), fetch };
}

describe('http-client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the answer as its schema reads it', async () => {
    const { client, fetch } = setUp(Response.json({ name: 'Plans' }));

    const name = await client.get('/things/1', nameSchema);

    expect(name).toBe('Plans');
    expect(fetch).toHaveBeenCalledWith('/api/things/1', { method: 'GET' });
  });

  it('fails when the answer is not what the schema expects', async () => {
    const { client } = setUp(Response.json({ title: 'Plans' }));

    await expect(client.get('/things/1', nameSchema)).rejects.toThrow('No name');
  });

  it('asks with a query, whatever is in it', async () => {
    const { client, fetch } = setUp(Response.json({ name: 'Plans' }));

    await client.get('/things', nameSchema, { host: 'git.example.com:8443', search: 'a & b' });

    expect(fetch.mock.calls[0]?.[0]).toBe('/api/things?host=git.example.com%3A8443&search=a+%26+b');
  });

  it.each(['post', 'patch'] as const)('sends a body as JSON with %s', async (method) => {
    const { client, fetch } = setUp(Response.json({ name: 'Plans' }));

    await client[method]('/things', nameSchema, { name: 'Plans' });

    expect(fetch).toHaveBeenCalledWith('/api/things', {
      method: method.toUpperCase(),
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"Plans"}'
    });
  });

  it('deletes without reading an answer, as there is none', async () => {
    const { client, fetch } = setUp(new Response(null, { status: 204 }));

    await client.delete('/things/1');

    expect(fetch).toHaveBeenCalledWith('/api/things/1', { method: 'DELETE' });
  });

  it.each([
    ['why the server refused', Response.json({ message: 'It is in use' }, { status: 409 }), 409, 'It is in use'],
    ['what was asked when the body does not say why', Response.json({}, { status: 500 }), 500, 'DELETE /api/things/1 answered 500'],
    ['what was asked when a proxy answered', new Response('<html>', { status: 502 }), 502, 'DELETE /api/things/1 answered 502']
  ])('fails with %s', async (_case, response, status, message) => {
    const { client } = setUp(response);

    const failure = client.delete('/things/1');

    await expect(failure).rejects.toBeInstanceOf(HttpError);
    await expect(failure).rejects.toMatchObject({ status, message });
  });
});
