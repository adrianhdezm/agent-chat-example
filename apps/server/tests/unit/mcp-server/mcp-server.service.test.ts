import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { McpServerService } from '../../../src/mcp-server/mcp-server.service.ts';
import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { SecretBox } from '../../../src/platform/lib/secret-box.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const github = { name: 'github', url: 'https://github.example.com/mcp', token: 'a-known-token' };
const elsewhere = 'https://other.example.com/mcp';

describe('mcp-server.service', () => {
  let daos: TestDb;
  let servers: McpServerService;
  beforeEach(() => {
    daos = createTestDb();
    servers = new McpServerService(daos.db, { secretBox: new SecretBox(randomBytes(32)) });
  });
  afterEach(() => {
    daos.close();
  });

  const savedToken = (mcpServerId: string) => daos.mcpServerTokenDao.get({ mcpServerId });

  it('says that a server has a token, and never which', () => {
    const { id } = servers.create(github);

    expect(servers.list()).toMatchObject([{ id, name: 'github', url: github.url, hasToken: true }]);
    expect(JSON.stringify(servers.list())).not.toContain(github.token);
    expect(savedToken(id)?.sealed).not.toContain(github.token);
  });

  it.each([
    ['another name keeps', { name: 'code' }, true],
    ['the same address keeps', { url: github.url }, true],
    ['another address deletes', { url: elsewhere }, false],
    ['another address that comes with a token replaces', { url: elsewhere, token: 'another' }, true],
    ['another token replaces', { token: 'another' }, true],
    ['no token deletes', { token: null }, false]
  ])('%s the token', (_case, changes, hasToken) => {
    const { id } = servers.create(github);

    const changed = servers.update(id, changes);

    expect(changed.hasToken).toBe(hasToken);
    expect(savedToken(id) !== null).toBe(hasToken);
  });

  it('has no token for a server that was given that of another, or another address, in the database', () => {
    // Arrange
    const { id } = servers.create(github);
    const tracker = servers.create({ name: 'tracker', url: github.url, token: null });

    // Act
    daos.mcpServerDao.update({ id: tracker.id, sealedToken: savedToken(id)?.sealed });
    daos.mcpServerDao.update({ id, url: elsewhere });

    // Assert
    expect(servers.list().map(({ hasToken }) => hasToken)).toEqual([false, false]);
  });

  it('has no token once the key is another, and takes a new one', () => {
    const { id } = servers.create(github);

    const later = new McpServerService(daos.db, { secretBox: new SecretBox(randomBytes(32)) });

    expect(later.list()).toMatchObject([{ id, hasToken: false }]);
    expect(later.update(id, { token: 'again' }).hasToken).toBe(true);
  });

  it('saves nothing of a server whose token cannot be encrypted, and works without tokens', () => {
    const keyless = new McpServerService(daos.db, { secretBox: null });

    expect(() => keyless.create(github)).toThrow(ConflictError);
    expect(keyless.list()).toEqual([]);
    const { id } = keyless.create({ ...github, token: null });
    expect(() => keyless.update(id, { name: 'code', token: 'a-known-token' })).toThrow(ConflictError);
    expect(keyless.list()).toMatchObject([{ name: 'github', hasToken: false }]);
  });

  it('changes nothing of a server when its new name is taken', () => {
    servers.create({ ...github, name: 'tracker' });
    const { id } = servers.create(github);

    expect(() => servers.update(id, { name: 'tracker', url: elsewhere })).toThrow(ConflictError);

    expect(servers.list()[0]).toMatchObject({ id, name: 'github', url: github.url, hasToken: true });
  });

  it('says the servers changed when one is created, changed or deleted, and not when a change changes nothing', () => {
    const onChange = vi.fn();
    servers.onMcpServersChange(onChange);

    const { id } = servers.create(github);
    servers.update(id, { token: 'another' });
    servers.update(id, { name: github.name, url: github.url });
    servers.delete(id);

    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
