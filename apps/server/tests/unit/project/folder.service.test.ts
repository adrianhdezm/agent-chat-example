import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FolderService } from '../../../src/project/folder.service.ts';

describe('FolderService', () => {
  const folderService = new FolderService();
  let home: string;
  beforeEach(() => {
    home = realpathSync(mkdtempSync(path.join(tmpdir(), 'folders-')));
    vi.stubEnv('HOME', home);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true });
  });

  it('lists the folders in one by name, without files and what is hidden, and says which are repositories', () => {
    for (const folder of ['web10', 'web9/.git', '.cache']) {
      mkdirSync(path.join(home, folder), { recursive: true });
    }
    writeFileSync(path.join(home, 'notes.txt'), '');
    symlinkSync(path.join(home, 'web10'), path.join(home, 'link'));
    symlinkSync(path.join(home, 'gone'), path.join(home, 'broken'));

    expect(folderService.list('~')).toEqual({
      folder: home,
      parent: path.dirname(home),
      folders: [
        { name: 'link', folder: path.join(home, 'link'), isRepository: false },
        { name: 'web9', folder: path.join(home, 'web9'), isRepository: true },
        { name: 'web10', folder: path.join(home, 'web10'), isRepository: false }
      ]
    });
  });

  it('does not look into a folder macOS asks the user about before they open it', () => {
    mkdirSync(path.join(home, 'Documents/.git'), { recursive: true });

    expect(folderService.list('~').folders).toMatchObject([{ name: 'Documents', isRepository: false }]);
  });

  it('has nothing above the topmost folder', () => {
    expect(folderService.list('/').parent).toBeNull();
  });

  it('says when a folder is not there, or is none', () => {
    writeFileSync(path.join(home, 'notes.txt'), '');

    expect(() => folderService.list('~/gone')).toThrow(`There is no folder ${home}/gone on the computer Cortex runs on.`);
    expect(() => folderService.list('~/notes.txt')).toThrow(`Cortex cannot look into ${home}/notes.txt.`);
  });
});
