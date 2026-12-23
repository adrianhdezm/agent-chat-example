import type { CodexRpcError } from './codex-rpc-error.ts';

const FAILURES = ['threadNotFound', 'turnNotFound', 'providerChanged', 'providerGone'] as const;

/**
 * Why a thread could not be resumed, when a new thread can take its place: Codex no longer has it, or the turn it was to go on from,
 * it was made with another model provider than the one asked for, or its provider is no longer configured.
 */
export type ResumeFailure = (typeof FAILURES)[number];

/**
 * What Codex says in each case. It answers all of them with the same JSON-RPC code, -32600, and finds no thread by its id before it is
 * loaded, so only the words tell them apart. They are those of the Codex this package installs: `tests/real-codex.test.ts` runs it to
 * keep them so.
 */
const MESSAGES: Record<ResumeFailure, string> = {
  threadNotFound: 'no rollout found for thread id',
  turnNotFound: 'turn not found',
  providerChanged: "Cannot change this thread's model provider",
  // The end of it: the quotes around the provider's name are typographic ones.
  providerGone: 'which is no longer configured'
};

/** Why `thread/resume` failed, or the `thread/fork` that resumes at a turn, when it is one of the known reasons. */
export function resumeFailureOf(error: CodexRpcError): ResumeFailure | undefined {
  if (error.method !== 'thread/resume' && error.method !== 'thread/fork') {
    return undefined;
  }
  return FAILURES.find((failure) => error.message.includes(MESSAGES[failure]));
}
