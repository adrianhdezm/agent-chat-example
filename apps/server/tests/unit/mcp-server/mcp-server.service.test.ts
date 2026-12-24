import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { McpServerService } from '../../../src/mcp-server/mcp-server.service.ts';
import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { NotFoundError } from '../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const tokenId = crypto.randomUUID();
const authorization = { name: 'Authorization', text: 'Bearer', tokenId };
const team = { name: 'X-Team', text: 'design', tokenId: null };
const github = { name: 'github', url: 'https://github.example.com/mcp', headers: [authorization, team] };
const elsewhere = 'https://other.example.com/mcp';

describe('mcp-server.service', () => {
  let daos: TestDb;
  let servers: McpServerService;
  beforeEach(() => {
    daos = createTestDb();
    servers = new McpServerService(daos.db, { beforeDelete: vi.fn(), hasToken: (id) => id === tokenId });
  });
  afterEach(() => {
    daos.close();
  });

  it('calls beforeDelete while the server is still there, and not for one there is not', () => {
    const beforeDelete = vi.fn((id: string) => servers.find(id)?.name);
    servers = new McpServerService(daos.db, { beforeDelete, hasToken: () => true });
    const { id } = servers.create(github);

    servers.delete(id);

    expect(beforeDelete).toHaveReturnedWith('github');
    expect(() => {
      servers.delete(id);
    }).toThrow(NotFoundError);
    expect(beforeDelete).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another name leaves the headers alone', { name: 'code' }, [authorization, team]],
    ['the same address leaves them alone', { url: github.url }, [authorization, team]],
    ['another address takes out those that include a token', { url: elsewhere }, [team]],
    ['another address keeps the headers that come with it', { url: elsewhere, headers: [authorization] }, [authorization]],
    ['a list takes the place of the saved one', { headers: [team] }, [team]]
  ])('%s', (_case, changes, headers) => {
    const { id } = servers.create(github);

    expect(servers.update(id, changes)).toMatchObject({ ...github, ...changes, headers });
    expect(servers.list()).toMatchObject([{ id, headers }]);
  });

  it('takes no token there is not, in a header or the address, and changes nothing then', () => {
    const headers = [{ ...authorization, tokenId: crypto.randomUUID() }];
    const created = servers.create(github);

    expect(() => servers.create({ ...github, name: 'other', headers })).toThrow(ConflictError);
    expect(() => servers.update(created.id, { name: 'code', headers })).toThrow(ConflictError);
    expect(() => servers.update(created.id, { url: `${elsewhere}/{${crypto.randomUUID()}}` })).toThrow(ConflictError);

    expect(servers.list()).toEqual([created]);
  });

  it('changes nothing of a server when its new name is taken, or when there is none', () => {
    servers.create({ ...github, name: 'tracker' });
    const created = servers.create(github);

    expect(() => servers.update(created.id, { name: 'tracker', url: elsewhere })).toThrow(ConflictError);
    expect(() => servers.update(crypto.randomUUID(), { name: 'code' })).toThrow(NotFoundError);

    expect(servers.list()[0]).toEqual(created);
  });

  it('takes the headers that include a token from every server, leaves the others, and says so once', () => {
    servers.create(github);
    servers.create({ ...github, name: 'tracker', headers: [authorization] });
    const onChange = vi.fn();
    servers.onMcpServersChange(onChange);

    servers.forgetToken(tokenId);
    servers.forgetToken(tokenId);

    expect(servers.list().map(({ headers }) => headers)).toEqual([[team], []]);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('keeps a token that is in an address, with every header that includes it', () => {
    servers.create(github);
    servers.create({ name: 'search', url: `${elsewhere}?key={${tokenId}}`, headers: [] });
    const before = servers.list();

    expect(() => {
      servers.forgetToken(tokenId);
    }).toThrow('in the address of search.');

    expect(servers.list()).toEqual(before);
  });

  it('says the servers changed when one is created, changed or deleted', () => {
    const onChange = vi.fn();
    servers.onMcpServersChange(onChange);

    const { id } = servers.create(github);
    servers.update(id, { headers: [] });
    servers.delete(id);

    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
