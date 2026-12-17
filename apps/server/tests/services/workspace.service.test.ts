import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createWorkspace } from '../../src/services/workspace.service.ts';

describe('workspace.service', () => {
  let root: string;
  let bases: string;
  beforeEach(() => {
    root = path.join(mkdtempSync(path.join(tmpdir(), 'workspace-test-')), 'workspace');
    bases = path.join(path.dirname(root), 'git');
  });
  afterEach(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
  });

  it('makes a folder for an environment, and refuses one that is there already', () => {
    const workspace = createWorkspace(root, bases);

    expect(workspace.create('app')).toBe(true);
    expect(workspace.create('app')).toBe(false);
    mkdirSync(path.join(root, 'my-project'));
    expect(workspace.create('my-project')).toBe(false);
    workspace.remove('app');
    expect(workspace.create('app')).toBe(true);
  });

  it('opens where the agents of an environment work, apart from the rest of its folder, and makes it when it is not there', () => {
    const workspace = createWorkspace(root, bases);

    expect(workspace.openShared('default')).toBe(path.join(root, 'default', 'shared'));
    expect(existsSync(path.join(root, 'default', 'shared'))).toBe(true);
    expect(workspace.openShared(null)).toBe(root);
    // Where the server runs git: nothing in the workspace, as threads from before work in all of it.
    expect(workspace.basePath('default', 'app')).toBe(path.join(bases, 'default', 'app'));
  });

  it('counts what is in a working copy besides its repositories, and removes it, and nothing a link leads to', async () => {
    const workspace = createWorkspace(root, bases);
    const [copy, linked] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
    const elsewhere = path.join(root, 'elsewhere');
    mkdirSync(path.join(workspace.copyPath('app', copy), 'deep'), { recursive: true });
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, workspace.copyPath('app', linked));

    expect(workspace.openEmptyCopy('app', copy)).toBe(workspace.copyPath('app', copy));
    mkdirSync(path.join(workspace.copyPath('app', copy), '.claude'));
    mkdirSync(path.join(workspace.copyPath('app', copy), 'my-repository'));
    expect(await workspace.countOthers('app', copy, ['my-repository'])).toBe(1);

    await workspace.removeCopy('app', copy);
    expect(await workspace.countOthers('app', copy, [])).toBe(0);
    await workspace.removeCopy('app', copy);

    expect(existsSync(workspace.copyPath('app', copy))).toBe(false);
    await expect(workspace.removeCopy('app', linked)).rejects.toThrow('is no working copy');
    await expect(workspace.removeCopy('app', '..')).rejects.toThrow('is no working copy');
    expect(existsSync(elsewhere)).toBe(true);
  });
});
