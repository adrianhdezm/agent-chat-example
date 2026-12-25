import { describe, expect, it } from 'vitest';

import { emptyRepositoryFields, listNames, toNewRepository, vsCodeUrlOf } from '~/helpers/repository.helper';

describe('repository.helper', () => {
  it.each([
    ['a name', { githubName: 'acme/api' }, { from: 'github', name: 'acme/api' }],
    [
      'an address and a folder to clone into',
      { githubName: ' https://github.com/acme/api.git ', parentFolder: ' ~/code ' },
      { from: 'github', name: 'acme/api', parentFolder: '~/code' }
    ],
    [
      'a local folder, whatever was typed for GitHub',
      { from: 'folder', folder: '/code/api', githubName: 'x' },
      { from: 'folder', folder: '/code/api' }
    ],
    [
      'one with a setup command',
      { from: 'folder', folder: '/code/api', setupCommand: ' make ' },
      { from: 'folder', folder: '/code/api', setupCommand: 'make' }
    ]
  ] as const)('asks the server for %s', (_case, fields, expected) => {
    expect(toNewRepository({ ...emptyRepositoryFields, ...fields })).toEqual(expected);
  });

  it.each([
    ['nothing', {}, 'such as owner/name'],
    ['an address elsewhere', { githubName: 'https://gitlab.com/acme/api' }, 'such as owner/name'],
    ['part of a path to clone into', { githubName: 'acme/api', parentFolder: 'code' }, 'the folder to clone into'],
    ['part of a path', { from: 'folder', folder: 'code/api' }, 'the whole path of the folder']
  ] as const)('says what is wrong with %s', (_case, fields, expected) => {
    expect(toNewRepository({ ...emptyRepositoryFields, ...fields })).toContain(expected);
  });

  it('lists names in words', () => {
    expect(listNames([{ name: 'api' }, { name: 'web' }])).toBe('api and web');
  });

  it.each([
    ['/home/me/code/api', 'vscode://file/home/me/code/api/?windowId=_blank'],
    ['/Users/me/My code/50% #1?', 'vscode://file/Users/me/My%20code/50%25%20%231%3F/?windowId=_blank']
  ])('has VS Code open %s in a window of its own', (folder, url) => {
    expect(vsCodeUrlOf(folder)).toBe(url);
  });
});
