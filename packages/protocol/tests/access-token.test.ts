import { describe, expect, it } from 'vitest';

import { accessTokenChangesSchema, accessTokenNameSchema, accessTokenValueSchema, newAccessTokenSchema } from '../src/index.ts';

describe('access-token', () => {
  it.each(['github', 'github-work', 'v2'])('takes the name %s', (name) => {
    expect(accessTokenNameSchema.safeParse(name).success).toBe(true);
  });

  it.each(['', 'GitHub', 'my token', '-git', 'a--b', 'n'.repeat(65)])('refuses the name "%s"', (name) => {
    expect(accessTokenNameSchema.safeParse(name).success).toBe(false);
  });

  it('takes a token without the space around it, as it is pasted', () => {
    expect(accessTokenValueSchema.parse(' ghp_a1/b+c=\n')).toBe('ghp_a1/b+c=');
  });

  it.each(['', ' ', 'Bearer ghp_a1', 'a\r\nb', 'tökén', 'x'.repeat(8193)])('refuses the token %j', (value) => {
    expect(accessTokenValueSchema.safeParse(value).success).toBe(false);
  });

  it('takes a new token whole, and a change in part, with nothing else beside them', () => {
    expect(newAccessTokenSchema.safeParse({ name: 'github' }).success).toBe(false);
    expect(accessTokenChangesSchema.safeParse({ name: 'github' }).success).toBe(true);
    expect(accessTokenChangesSchema.safeParse({ name: 'github', isReadable: true }).success).toBe(false);
  });
});
