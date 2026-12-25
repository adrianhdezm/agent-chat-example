import { describe, expect, it } from 'vitest';

import { fileKind, formatFileSize, isPicture } from '~/helpers/thread-file.helper';

describe('thread-file.helper', () => {
  it.each([
    [0, '0 B'],
    [1023, '1,023 B'],
    [1024, '1 kB'],
    [4300, '4.2 kB'],
    [50_000, '49 kB'],
    [1024 * 1024 - 1, '1 MB'],
    [25 * 1024 * 1024, '25 MB']
  ])('says %i bytes as %s', (bytes, said) => {
    expect(formatFileSize(bytes)).toBe(said);
  });

  it.each([
    ['report.pdf', 'PDF'],
    ['archive.tar.gz', 'GZ'],
    ['Makefile', null],
    ['.env', null],
    ['notes.', null]
  ])('knows the kind of %s as %s', (name, kind) => {
    expect(fileKind(name)).toBe(kind);
  });

  it('shows as a picture only what a browser can', () => {
    expect(['image/png', 'image/svg+xml', 'image/heic', 'application/pdf'].filter((contentType) => isPicture({ contentType }))).toEqual([
      'image/png',
      'image/svg+xml'
    ]);
  });
});
