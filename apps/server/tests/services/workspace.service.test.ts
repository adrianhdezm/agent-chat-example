import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createWorkspace } from '../../src/services/workspace.service.ts';

describe('workspace.service', () => {
  let root: string;
  beforeEach(() => {
    root = path.join(mkdtempSync(path.join(tmpdir(), 'workspace-test-')), 'workspace');
  });
  afterEach(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
  });

  it('makes a folder for an environment, and refuses one that is there already', () => {
    const workspace = createWorkspace(root);

    expect(workspace.create('app')).toBe(true);
    expect(workspace.create('app')).toBe(false);
    mkdirSync(path.join(root, 'my-project'));
    expect(workspace.create('my-project')).toBe(false);
    workspace.remove('app');
    expect(workspace.create('app')).toBe(true);
  });

  it('opens where the agents of an environment work, apart from the rest of its folder, and makes it when it is not there', () => {
    const workspace = createWorkspace(root);

    expect(workspace.openShared('default')).toBe(path.join(root, 'default', 'shared'));
    expect(existsSync(path.join(root, 'default', 'shared'))).toBe(true);
    expect(workspace.openShared(null)).toBe(root);
  });

  it('makes a working copy, and removes it with what is in it, and nothing a link leads to', async () => {
    const workspace = createWorkspace(root);
    const [copy, linked] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
    const elsewhere = path.join(root, 'elsewhere');
    mkdirSync(elsewhere, { recursive: true });

    const folder = workspace.openCopy('app', copy);
    expect(folder).toBe(path.join(root, 'app', 'copies', copy));
    mkdirSync(path.join(folder, 'deep'));
    expect(workspace.openCopy('app', copy)).toBe(folder);
    symlinkSync(elsewhere, path.join(root, 'app', 'copies', linked));

    await workspace.removeCopy('app', copy);
    await workspace.removeCopy('app', copy);

    expect(existsSync(folder)).toBe(false);
    await expect(workspace.removeCopy('app', linked)).rejects.toThrow('is no working copy');
    await expect(workspace.removeCopy('app', '..')).rejects.toThrow('is no working copy');
    expect(existsSync(elsewhere)).toBe(true);
  });
});
