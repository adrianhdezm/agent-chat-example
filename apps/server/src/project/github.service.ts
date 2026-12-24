import { z } from 'zod';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import { type CommandResult, runCommand } from '../platform/lib/run-command.ts';
import { failureOf } from './helpers/git-failure.helper.ts';
import {
  CLONE_TIMEOUT_MS,
  COMMAND_TIMEOUT_MS,
  GH_LOGGED_OUT_EXIT_CODE,
  GH_LOGGED_OUT_MESSAGE,
  GH_MISSING_MESSAGE,
  TOO_LONG_MESSAGE,
  UNATTENDED_VARIABLES
} from './project.constants.ts';

const viewSchema = z.object({ nameWithOwner: z.string(), viewerPermission: z.string().nullable() });
const MAY_PUSH = ['ADMIN', 'MAINTAIN', 'WRITE'];

/** A repository on GitHub, as the login of this machine sees it. */
export interface GithubRepository {
  /** Its `owner/name`, in the case GitHub has it in. */
  readonly name: string;
  readonly canPush: boolean;
}

/** GitHub, through the GitHub CLI: its login, on this machine, is the only one, and says which repositories there are and what may be done. */
export class GithubService {
  readonly #gh: string;

  /** `gh` is the program to run, as tests name another. */
  constructor(gh = 'gh') {
    this.#gh = gh;
  }

  /** Throws `ConflictError`, which says why, when there is no such repository for the login, or no login. */
  async find(name: string): Promise<GithubRepository> {
    const args = ['repo', 'view', name, '--json', 'nameWithOwner,viewerPermission'];
    const { exitCode, stdout, stderr } = await this.#run(args, AbortSignal.timeout(COMMAND_TIMEOUT_MS));
    if (exitCode !== 0) {
      throw new ConflictError(
        stderr.includes('Could not resolve to a Repository')
          ? `GitHub has no ${name}, or your login does not see it.`
          : `GitHub could not be asked for ${name}: ${failureOf(stderr)}`
      );
    }
    const { nameWithOwner, viewerPermission } = viewSchema.parse(JSON.parse(stdout));
    return { name: nameWithOwner, canPush: viewerPermission !== null && MAY_PUSH.includes(viewerPermission) };
  }

  /** Clones a repository into a folder that is not there yet, or is empty. git takes away what it made when it does not get to the end. */
  async clone(name: string, folder: string, signal: AbortSignal): Promise<void> {
    const until = AbortSignal.any([signal, AbortSignal.timeout(CLONE_TIMEOUT_MS)]);
    const { exitCode, stderr } = await this.#run(['repo', 'clone', name, folder], until);
    if (exitCode !== 0) {
      throw new ConflictError(`Could not clone it: ${failureOf(stderr)}`);
    }
  }

  async #run(args: readonly string[], signal: AbortSignal): Promise<CommandResult> {
    try {
      const result = await runCommand(this.#gh, args, { env: { ...process.env, ...UNATTENDED_VARIABLES }, signal });
      if (result.exitCode === GH_LOGGED_OUT_EXIT_CODE) {
        throw new ConflictError(GH_LOGGED_OUT_MESSAGE);
      }
      return result;
    } catch (err) {
      if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
        throw new ConflictError(GH_MISSING_MESSAGE);
      }
      if (err instanceof Error && err.name === 'TimeoutError') {
        throw new ConflictError(TOO_LONG_MESSAGE);
      }
      throw err;
    }
  }
}
