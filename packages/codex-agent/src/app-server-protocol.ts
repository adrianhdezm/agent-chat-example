import { z } from 'zod';

import type { ClientRequest } from './generated/ClientRequest.ts';
import type { InitializeResponse } from './generated/InitializeResponse.ts';
import type { ServerNotification } from './generated/ServerNotification.ts';
import type { ServerRequest } from './generated/ServerRequest.ts';
import type { GetAccountRateLimitsResponse } from './generated/v2/GetAccountRateLimitsResponse.ts';
import type { LoginAccountResponse } from './generated/v2/LoginAccountResponse.ts';
import type { SkillsExtraRootsSetResponse } from './generated/v2/SkillsExtraRootsSetResponse.ts';
import type { SkillsListResponse } from './generated/v2/SkillsListResponse.ts';
import type { ThreadBackgroundTerminalsTerminateResponse } from './generated/v2/ThreadBackgroundTerminalsTerminateResponse.ts';
import type { ThreadForkResponse } from './generated/v2/ThreadForkResponse.ts';
import type { ThreadInjectItemsResponse } from './generated/v2/ThreadInjectItemsResponse.ts';
import type { ThreadResumeResponse } from './generated/v2/ThreadResumeResponse.ts';
import type { ThreadSetNameResponse } from './generated/v2/ThreadSetNameResponse.ts';
import type { ThreadStartResponse } from './generated/v2/ThreadStartResponse.ts';
import type { TurnInterruptResponse } from './generated/v2/TurnInterruptResponse.ts';
import type { TurnStartResponse } from './generated/v2/TurnStartResponse.ts';
import type { TurnSteerResponse } from './generated/v2/TurnSteerResponse.ts';

/** What the app server answers each request this package sends with, and its tests. */
export interface Responses {
  initialize: InitializeResponse;
  'account/login/start': LoginAccountResponse;
  'account/rateLimits/read': GetAccountRateLimitsResponse;
  'skills/extraRoots/set': SkillsExtraRootsSetResponse;
  'skills/list': SkillsListResponse;
  'thread/start': ThreadStartResponse;
  'thread/resume': ThreadResumeResponse;
  'thread/fork': ThreadForkResponse;
  'thread/inject_items': ThreadInjectItemsResponse;
  'thread/name/set': ThreadSetNameResponse;
  'turn/start': TurnStartResponse;
  'turn/steer': TurnSteerResponse;
  'turn/interrupt': TurnInterruptResponse;
  'thread/backgroundTerminals/terminate': ThreadBackgroundTerminalsTerminateResponse;
}
export type Method = keyof Responses;
export type ParamsOf<M extends Method> = Extract<ClientRequest, { method: M }>['params'];

const idSchema = z.union([z.string(), z.number()]);

/** A line the app server writes: the answer to a request, a notification, or a request of its own. */
export const incomingSchema = z.union([
  z.object({ id: idSchema, error: z.object({ code: z.number(), message: z.string() }) }),
  z.object({ id: idSchema, result: z.unknown() }),
  z.object({ id: idSchema, method: z.string(), params: z.unknown() }),
  z.object({ method: z.string(), params: z.unknown() })
]);

/*
 * The types come from the same `codex` that writes these lines (`pnpm generate`), so a line is taken for what its method says it is:
 * checking each field again here would only repeat the generated types.
 */

export function isServerNotification(message: { method: string; params: unknown }): message is ServerNotification {
  return typeof message.params === 'object' || message.params === undefined;
}

export function isServerRequest(message: { id: string | number; method: string; params: unknown }): message is ServerRequest {
  return typeof message.params === 'object';
}

export function isResponseTo<M extends Method>(_method: M, result: unknown): result is Responses[M] {
  return typeof result === 'object' && result !== null;
}
