import { stripVTControlCharacters } from 'node:util';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import { detachHardLinks } from '../platform/lib/detach-hard-links.ts';
import { type CommandResult, runCommand } from '../platform/lib/run-command.ts';
import { logger } from '../platform/logger.ts';
import { setupFailure, setupVariables } from './helpers/setup.helper.ts';
import { SETUP_TIMEOUT_MS } from './thread.constants.ts';

/**
 * Sets a new worktree up with the command the user gave for its repository, as `pnpm install`: no agent has a network to do so. It runs
 * as the user would run it, outside any sandbox, so only before an agent has the folder.
 */
export class SetupService {
  /** Throws `ConflictError`, which says why, when it fails or takes too long, and the signal's reason once that is aborted. */
  async run(folder: string, command: string, signal: AbortSignal): Promise<void> {
    const { exitCode, stdout } = await this.#runIn(folder, command, signal);
    if (exitCode !== 0) {
      logger.warn({ folder, command, exitCode, output: stdout.slice(-4000) }, 'worktree not set up');
      throw new ConflictError(setupFailure(stripVTControlCharacters(stdout)));
    }
    // Package managers link to their store, which every project of the user's shares: the agent could change it there through them.
    await detachHardLinks(folder, signal);
  }

  async #runIn(folder: string, command: string, signal: AbortSignal): Promise<CommandResult> {
    const timeout = AbortSignal.timeout(SETUP_TIMEOUT_MS);
    try {
      // It ends at the first line that fails, and writes all to one place, in order.
      return await runCommand('sh', ['-ec', `exec 2>&1\n${command}`], {
        cwd: folder,
        env: setupVariables(process.env, folder),
        signal: AbortSignal.any([signal, timeout])
      });
    } catch (err) {
      if (timeout.aborted && !signal.aborted) {
        throw new ConflictError(`it took more than ${String(SETUP_TIMEOUT_MS / 60_000)} minutes`);
      }
      throw err;
    }
  }
}
