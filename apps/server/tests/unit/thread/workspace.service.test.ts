import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WorkspaceService } from '../../../src/thread/workspace.service.ts';

const [threadId, linkedId] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];

describe('workspace.service', () => {
  let root: string;
  beforeEach(() => {
    root = path.join(mkdtempSync(path.join(tmpdir(), 'workspace-test-')), 'workspace');
  });
  afterEach(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
  });

  it('makes the folder of a thread when it is first opened, and removes it with what is in it', async () => {
    const workspace = new WorkspaceService(root);

    const folder = workspace.open(threadId);
    expect(folder).toBe(path.join(root, threadId));
    mkdirSync(path.join(folder, 'deep'));
    expect(workspace.open(threadId)).toBe(folder);
    expect(existsSync(path.join(folder, 'deep'))).toBe(true);

    await workspace.remove(threadId);
    expect(existsSync(folder)).toBe(false);
    await workspace.remove(threadId);
  });

  it('removes nothing but the folder of a thread, also when a link leads elsewhere', async () => {
    const workspace = new WorkspaceService(root);
    const elsewhere = path.join(root, 'elsewhere');
    mkdirSync(elsewhere, { recursive: true });
    symlinkSync(elsewhere, path.join(root, linkedId));

    await expect(workspace.remove(linkedId)).rejects.toThrow("is no thread's folder");
    await expect(workspace.remove('elsewhere')).rejects.toThrow("is no thread's folder");
    await expect(workspace.remove('..')).rejects.toThrow("is no thread's folder");

    expect(existsSync(elsewhere)).toBe(true);
  });
});
