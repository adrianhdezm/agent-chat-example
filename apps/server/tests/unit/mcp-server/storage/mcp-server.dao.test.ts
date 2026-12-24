import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { CreateMcpServerInput } from '../../../../src/mcp-server/storage/mcp-server.schema.ts';
import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

function serverNamed(name: string, ...headers: CreateMcpServerInput['headers']): CreateMcpServerInput {
  return { name, url: `https://${name}.example.com/mcp`, headers };
}

const tokenId = crypto.randomUUID();
const key = { name: 'X-Key', text: '', tokenId };
const team = { name: 'X-Team', text: 'design', tokenId: null };

describe('mcp-server.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('creates a server with its headers, in their order, or without any, and lists the servers by name', () => {
    const tracker = daos.mcpServerDao.create(serverNamed('tracker', team, key));
    const github = daos.mcpServerDao.create(serverNamed('github'));

    expect(daos.mcpServerDao.listAll()).toEqual([github, tracker]);
    expect(tracker.headers).toEqual([team, key]);
    expect(github.headers).toEqual([]);
  });

  it('finds a server by its name, and keeps two from sharing one', () => {
    const { id } = daos.mcpServerDao.create(serverNamed('github'));

    expect(daos.mcpServerDao.getByName({ name: 'github' })?.id).toBe(id);
    expect(daos.mcpServerDao.getByName({ name: 'tracker' })).toBeNull();
    expect(() => daos.mcpServerDao.create(serverNamed('github'))).toThrow();
  });

  it('finds the servers with a token in their address or a header, whatever else they have', () => {
    const { id } = daos.mcpServerDao.create(serverNamed('github', team, key));
    daos.mcpServerDao.create(serverNamed('tracker', team));
    daos.mcpServerDao.create(serverNamed('wiki', { ...key, tokenId: crypto.randomUUID() }));
    daos.mcpServerDao.create(serverNamed('open'));
    const search = daos.mcpServerDao.create({ ...serverNamed('search'), url: `https://search.example.com/{${tokenId}}/mcp` });

    expect(daos.mcpServerDao.listByToken({ tokenId }).map((server) => server.id)).toEqual([id, search.id]);
    expect(daos.mcpServerDao.listByToken({ tokenId: crypto.randomUUID() })).toEqual([]);
  });

  it('changes what is given of a server, and deletes it', () => {
    const { id } = daos.mcpServerDao.create(serverNamed('github', key));

    expect(daos.mcpServerDao.update({ id, name: 'code' })).toMatchObject({ name: 'code', headers: [key] });
    expect(daos.mcpServerDao.update({ id, headers: [team] })).toMatchObject({ name: 'code', headers: [team] });
    daos.mcpServerDao.delete({ id });
    expect(daos.mcpServerDao.get({ id })).toBeNull();
  });

  it('throws when the server to change or delete is not there', () => {
    const id = crypto.randomUUID();

    expect(() => daos.mcpServerDao.update({ id, name: 'code' })).toThrow(NotFoundError);
    expect(() => {
      daos.mcpServerDao.delete({ id });
    }).toThrow(NotFoundError);
  });
});
