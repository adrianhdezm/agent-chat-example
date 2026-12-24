import {
  type AccessToken,
  type AccessTokenChanges,
  MAX_ACCESS_TOKEN_NAME_LENGTH,
  type NewAccessToken,
  accessTokenChangesSchema,
  newAccessTokenSchema
} from '@cortex/protocol';

/** A token as the form shows it. */
export interface AccessTokenFieldValues {
  readonly name: string;
  /** What is to be saved, or nothing. The saved value never comes here. */
  readonly value: string;
}

/** What the form starts from: a token, or an empty one. */
export function fieldsOf(token: AccessToken | undefined): AccessTokenFieldValues {
  return { name: token?.name ?? '', value: '' };
}

/** Why what the form describes is no token, by the field that is wrong. */
function errorAt(field: PropertyKey | undefined): string {
  return field === 'name'
    ? `Name the token in lowercase letters, digits and single hyphens, as github-work, in up to ${String(MAX_ACCESS_TOKEN_NAME_LENGTH)} characters.`
    : 'Paste the token alone, without spaces or a word before it, as Bearer. That goes in the header.';
}

/** The new token the form describes, or why it is none. */
export function readNewToken(fields: AccessTokenFieldValues): NewAccessToken | string {
  const parsed = newAccessTokenSchema.safeParse(fields);
  return parsed.success ? parsed.data : errorAt(parsed.error.issues[0]?.path[0]);
}

/** What the form changes of a token, or why it cannot: with no value typed, the saved one stays. */
export function readTokenChanges({ name, value }: AccessTokenFieldValues): AccessTokenChanges | string {
  const parsed = accessTokenChangesSchema.safeParse(value.trim() === '' ? { name } : { name, value });
  return parsed.success ? parsed.data : errorAt(parsed.error.issues[0]?.path[0]);
}
