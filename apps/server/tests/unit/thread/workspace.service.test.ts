import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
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

  it('has the files of a thread beside its folder, and removes them with it, also when it has no folder yet', async () => {
    const workspace = new WorkspaceService(root);
    const folder = workspace.filesFolder(threadId);
    mkdirSync(folder, { recursive: true });

    await workspace.remove(threadId);

    expect(folder).toBe(path.join(root, '.files', threadId));
    expect(existsSync(folder)).toBe(false);
    expect(() => workspace.filesFolder('..')).toThrow("is no thread's id");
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

  describe('the skills of a thread', () => {
    const skill = {
      id: 'kept-1',
      threadId,
      skillId: 'skill-1',
      version: 1,
      name: 'release-notes',
      invocableBy: 'anyone' as const,
      description: 'Writes release notes.',
      instructions: 'Group them.',
      files: [
        { path: 'scripts/list.sh', content: '#!/bin/sh\ngit log' },
        { path: 'style.md', content: 'Short.' }
      ]
    };

    it('are laid out beside the folders of the threads, each skill in one of its own, and a script can be run', () => {
      const workspace = new WorkspaceService(root);

      const folder = workspace.putSkills(threadId, [skill]);

      expect(folder).toBe(path.join(root, '.skills', threadId, 'cortex'));
      const inSkill = (file: string): string => path.join(folder ?? '', 'skills/release-notes', file);
      expect(readFileSync(inSkill('SKILL.md'), 'utf8')).toContain('name: release-notes');
      expect(readFileSync(inSkill('style.md'), 'utf8')).toBe('Short.');
      expect(statSync(inSkill('scripts/list.sh')).mode & 0o111).not.toBe(0);
      expect(statSync(inSkill('style.md')).mode & 0o111).toBe(0);
    });

    it('take the place of those that were there, and leave nothing when there are none', () => {
      const workspace = new WorkspaceService(root);
      const folder = workspace.putSkills(threadId, [skill]) ?? '';

      workspace.putSkills(threadId, [{ ...skill, name: 'code-review', files: [] }]);
      expect(existsSync(path.join(folder, 'skills/release-notes'))).toBe(false);
      expect(existsSync(path.join(folder, 'skills/code-review/SKILL.md'))).toBe(true);

      expect(workspace.putSkills(threadId, [])).toBeUndefined();
      expect(existsSync(folder)).toBe(false);
    });

    it('are written nowhere but in their folder', () => {
      const workspace = new WorkspaceService(root);

      expect(() => workspace.putSkills(threadId, [{ ...skill, files: [{ path: '../../../../out.md', content: '' }] }])).toThrow(
        "is not in the folder of the thread's skills"
      );
      expect(() => workspace.putSkills('../elsewhere', [skill])).toThrow("is no thread's id");
      expect(existsSync(path.join(root, 'out.md'))).toBe(false);
    });

    it('are removed with the thread', async () => {
      const workspace = new WorkspaceService(root);
      workspace.open(threadId);
      workspace.putSkills(threadId, [skill]);

      await workspace.remove(threadId);

      expect(existsSync(path.join(root, '.skills', threadId))).toBe(false);
    });
  });
});
