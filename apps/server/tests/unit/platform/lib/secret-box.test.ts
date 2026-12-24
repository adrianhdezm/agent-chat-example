import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { SecretBox } from '../../../../src/platform/lib/secret-box.ts';

const box = new SecretBox(randomBytes(32));
const sealed = box.seal('a-token', 'here');

/** The sealed text with one bit of the byte at the index changed. */
function changedAt(index: number): string {
  const bytes = Buffer.from(sealed, 'base64');
  bytes.writeUInt8(bytes.readUInt8(index) ^ 1, index);
  return bytes.toString('base64');
}

describe('secret-box', () => {
  it('opens what it sealed, for the same place', () => {
    expect(box.open(sealed, 'here')).toBe('a-token');
  });

  it('seals the same text another way each time, and never as it is', () => {
    expect(box.seal('a-token', 'here')).not.toBe(sealed);
    expect(Buffer.from(sealed, 'base64').toString('latin1')).not.toContain('a-token');
  });

  it.each([
    ['for another place', box, sealed, 'there'],
    ['with another key', new SecretBox(randomBytes(32)), sealed, 'here'],
    ['with its nonce changed', box, changedAt(0), 'here'],
    ['with its tag changed', box, changedAt(12), 'here'],
    ['with its text changed', box, changedAt(28), 'here'],
    ['cut short', box, sealed.slice(0, 20), 'here'],
    ['that is empty', box, '', 'here']
  ])('does not open one %s', (_case, opener, text, place) => {
    expect(opener.open(text, place)).toBeNull();
  });
});
