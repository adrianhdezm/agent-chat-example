import { describe, expect, it } from 'vitest';

import { LocalOnlyGuard } from '../../../../../src/platform/transport/guards/local-only.guard.ts';

describe('local-only.guard', () => {
  const guard = new LocalOnlyGuard();

  it.each([
    ['no origin, as curl sends', { host: 'localhost:3001' }],
    ['the dev server as origin', { host: '127.0.0.1:3001', origin: 'http://localhost:5173' }],
    ['an IPv6 host', { host: '[::1]:3001', origin: 'http://[::1]:3001' }]
  ])('accepts %s', (_case, headers) => {
    expect(guard.canActivate(headers)).toBe(true);
  });

  it.each([
    ['another site as origin', { host: 'localhost:3001', origin: 'https://evil.example' }],
    ['an origin that only starts like localhost', { host: 'localhost:3001', origin: 'http://localhost.evil.example' }],
    ['an opaque origin', { host: 'localhost:3001', origin: 'null' }],
    ['a foreign host that resolves here', { host: 'evil.example:3001' }],
    ['no host', {}]
  ])('rejects %s', (_case, headers) => {
    expect(guard.canActivate(headers)).toBe(false);
  });
});
