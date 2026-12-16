import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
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

    expect(workspace.open('default')).toBe(path.join(root, 'default', 'shared'));
    expect(existsSync(path.join(root, 'default', 'shared'))).toBe(true);
    expect(workspace.open(null)).toBe(root);
  });
});
