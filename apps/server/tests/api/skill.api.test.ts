import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_SKILL_LENGTH, skillSchema, skillVersionSchema } from '@cortex/protocol';

import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

const notes = {
  name: 'release-notes',
  description: 'Writes release notes. Use it when a release is cut.',
  instructions: 'Group the notes by what changed for the reader.',
  files: [{ path: 'references/style.md', content: 'Short sentences.' }],
  invocableBy: 'anyone' as const
};

describe('skill API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api/skills${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const names = async () => {
    const response = await send('GET', '');
    return skillSchema
      .array()
      .parse(await response.json())
      .map(({ name }) => name);
  };

  it.each([
    ['in a writing system that takes three bytes a character', '日'],
    ['of characters JSON escapes', '\u0001']
  ])('takes a skill as long as one may be, %s', async (_what, character) => {
    const content = character.repeat(MAX_SKILL_LENGTH - notes.instructions.length);

    const created = await send('POST', '', { ...notes, files: [{ path: 'references/long.md', content }] });

    expect(created.status).toBe(201);
    expect(skillSchema.parse(await created.json()).files).toEqual([{ path: 'references/long.md', content }]);
  });

  it('creates, changes and deletes a skill, and tells every client each time', async () => {
    // Arrange
    const client = await TestClient.connect(server.wsUrl);
    const toldTimes = (count: number) =>
      vi.waitFor(() => {
        expect(client.ofType('skills_changed')).toHaveLength(count);
      });

    // Act and assert
    const created = await send('POST', '', { ...notes, description: `  ${notes.description} ` });
    expect(created.status).toBe(201);
    const skill = skillSchema.parse(await created.json());
    expect(skill).toMatchObject({ ...notes, version: 1 });
    expect(await names()).toEqual(['release-notes']);
    await toldTimes(1);

    const changed = await send('PATCH', `/${skill.id}`, { name: 'changelog', files: [] });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ name: 'changelog', version: 2, instructions: notes.instructions, files: [] });
    await toldTimes(2);

    expect((await send('DELETE', `/${skill.id}`)).status).toBe(204);
    expect(await names()).toEqual([]);
    await toldTimes(3);
  });

  it('keeps whether a message can call a skill, which can change without a new version', async () => {
    const created = await send('POST', '', { ...notes, invocableBy: 'agent' as const });
    const skill = skillSchema.parse(await created.json());

    const changed = await send('PATCH', `/${skill.id}`, { invocableBy: 'anyone' as const });

    expect(skill.invocableBy).toBe('agent');
    expect(skillSchema.parse(await changed.json())).toMatchObject({ invocableBy: 'anyone' as const, version: 1 });
  });

  it('lists the versions of a skill, the latest first, each with what the skill said then', async () => {
    const created = await send('POST', '', notes);
    const { id } = skillSchema.parse(await created.json());
    await send('PATCH', `/${id}`, { instructions: 'Keep them short.' });

    const response = await send('GET', `/${id}/versions`);

    expect(response.status).toBe(200);
    expect(skillVersionSchema.array().parse(await response.json())).toMatchObject([
      { version: 2, instructions: 'Keep them short.', files: notes.files },
      { version: 1, instructions: notes.instructions, files: notes.files }
    ]);
  });

  it.each([
    { what: 'a name that is taken', method: 'POST', body: notes, status: 409, message: /named release-notes$/ },
    {
      what: 'a change to one there is not',
      method: 'PATCH',
      id: UNKNOWN_ID,
      body: { name: 'other' },
      status: 404,
      message: 'Skill not found'
    },
    { what: 'deleting one there is not', method: 'DELETE', id: UNKNOWN_ID, status: 404, message: 'Skill not found' },
    { what: 'the versions of one there is not', method: 'GET', id: `${UNKNOWN_ID}/versions`, status: 404, message: 'Skill not found' },
    { what: 'an id that is none', method: 'DELETE', id: '1', status: 400, message: 'Invalid skill id' },
    { what: 'versions of an id that is none', method: 'GET', id: '1/versions', status: 400, message: 'Invalid skill id' },
    { what: 'a change with an id that is none', method: 'PATCH', id: '1', body: {}, status: 400, message: 'Invalid skill id' },
    { what: 'a name with a capital', method: 'POST', body: { ...notes, name: 'Notes' }, status: 400, message: 'Invalid skill' },
    {
      what: 'a skill without a description',
      method: 'POST',
      body: { ...notes, name: 'other', description: ' ' },
      status: 400,
      message: 'Invalid skill'
    },
    {
      what: 'a file outside its folder',
      method: 'POST',
      body: { ...notes, name: 'other', files: [{ path: '../secret', content: '' }] },
      status: 400,
      message: 'Invalid skill'
    },
    { what: 'an unknown field', method: 'PATCH', id: UNKNOWN_ID, body: { version: 3 }, status: 400, message: 'Invalid skill' },
    {
      what: 'a skill that does not say whether a message can call it',
      method: 'POST',
      body: { name: 'other', description: notes.description, instructions: notes.instructions, files: [] },
      status: 400,
      message: 'Invalid skill'
    }
  ])('refuses $what', async ({ method, id, body, status, message }) => {
    await send('POST', '', notes);
    const path = id === undefined ? '' : `/${id}`;

    const response = await send(method, path, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message: expect.stringMatching(message) as string });
    expect(await names()).toEqual(['release-notes']);
  });
});
