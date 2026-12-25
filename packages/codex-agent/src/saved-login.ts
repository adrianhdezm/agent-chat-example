import { AppServer } from './app-server.ts';
import { CodexRpcError } from './codex-rpc-error.ts';
import { CLIENT_INFO, type ProcessOptions, processFor } from './query-setup.ts';

/** What OpenAI says of a saved login: that it takes it, or not; `unknown` when it could not be asked. */
export type SavedLogin = 'accepted' | 'refused' | 'unknown';

/** The words of Codex 0.178 for a login that is no good, or that it cannot read. It has the same code for these as for a lost connection. */
const REFUSED = /401 Unauthorized|could not be refreshed|codex account authentication required/;

/**
 * Tries what `codex login` kept in `CODEX_HOME`, by reading how much of the plan is used: that asks OpenAI, starts no turn and costs
 * nothing. `unknown` also for a key that was saved there, which has no plan to read. It ends once its process has, and early with `signal`.
 */
export async function checkSavedLogin(
  options: Pick<ProcessOptions, 'cwd' | 'env' | 'config' | 'codexPath'>,
  signal?: AbortSignal
): Promise<SavedLogin> {
  const server = new AppServer(processFor(options), { notification: () => undefined, exit: () => undefined });
  // What waits for an answer fails as the process ends.
  const stop = (): void => void server.close();
  signal?.addEventListener('abort', stop);
  try {
    signal?.throwIfAborted();
    await server.request('initialize', { clientInfo: CLIENT_INFO, capabilities: null });
    server.initialized();
    await server.request('account/rateLimits/read', { excludeResetCreditDetails: true });
    return 'accepted';
  } catch (err) {
    return err instanceof CodexRpcError && REFUSED.test(err.message) ? 'refused' : 'unknown';
  } finally {
    signal?.removeEventListener('abort', stop);
    await server.close();
  }
}
