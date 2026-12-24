import type { AccessToken } from '@cortex/protocol';

import type { AccessTokenModel } from './access-token.schema.ts';

/** A token as the protocol has it: of its value, only whether it can be read. */
export function toAccessToken({ id, name, createdAt, updatedAt }: AccessTokenModel, isReadable: boolean): AccessToken {
  return { id, name, isReadable, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}
