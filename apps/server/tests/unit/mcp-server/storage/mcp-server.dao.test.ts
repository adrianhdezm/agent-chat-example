import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { CreateMcpServerInput } from '../../../../src/mcp-server/storage/mcp-server.schema.ts';
import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

function serverNamed(name: string, sealedToken: string | null = null): CreateMcpServerInput {
  return { id: crypto.randomUUID(), name, url: `https://${name}.example.com/mcp`, sealedToken };
}

describe('mcp-server.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  const sealedOf = (mcpServerId: string) => daos.mcpServerTokenDao.get({ mcpServerId })?.sealed;

  it('creates a server with its token, or without one, and lists the servers by name', () => {
    const tracker = daos.mcpServerDao.create(serverNamed('tracker', 'sealed'));
    const github = daos.mcpServerDao.create(serverNamed('github'));

    expect(daos.mcpServerDao.listAll()).toEqual([github, tracker]);
    expect(sealedOf(tracker.id)).toBe('sealed');
    expect(sealedOf(github.id)).toBeUndefined();
  });

  it('finds a server by its name, and keeps two from sharing one, leaving no token of the second', () => {
    const { id } = daos.mcpServerDao.create(serverNamed('github'));
    const second = serverNamed('github', 'sealed');

    expect(daos.mcpServerDao.getByName({ name: 'github' })?.id).toBe(id);
    expect(daos.mcpServerDao.getByName({ name: 'tracker' })).toBeNull();
    expect(() => daos.mcpServerDao.create(second)).toThrow();
    expect(sealedOf(second.id)).toBeUndefined();
  });

  it('keeps the token of a server that changes, replaces it, or deletes it, as it is told', () => {
    const { id } = daos.mcpServerDao.create(serverNamed('github', 'first'));

    daos.mcpServerDao.update({ id, name: 'code' });
    expect(daos.mcpServerDao.get({ id })?.name).toBe('code');
    expect(sealedOf(id)).toBe('first');
    daos.mcpServerDao.update({ id, sealedToken: 'second' });
    expect(sealedOf(id)).toBe('second');
    daos.mcpServerDao.update({ id, sealedToken: null });
    expect(sealedOf(id)).toBeUndefined();
  });

  it('deletes a server with its token', () => {
    const { id } = daos.mcpServerDao.create(serverNamed('github', 'sealed'));

    daos.mcpServerDao.delete({ id });

    expect(daos.mcpServerDao.get({ id })).toBeNull();
    expect(sealedOf(id)).toBeUndefined();
  });

  it('throws when the server to change or delete is not there', () => {
    const { id } = serverNamed('github');

    expect(() => daos.mcpServerDao.update({ id, name: 'code', sealedToken: 'sealed' })).toThrow(NotFoundError);
    expect(() => {
      daos.mcpServerDao.delete({ id });
    }).toThrow(NotFoundError);
  });
});
