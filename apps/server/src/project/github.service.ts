import { z } from 'zod';

import type { PullRequestState } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import { type CommandResult, runCommand } from '../platform/lib/run-command.ts';
import { failureOf } from './helpers/git-failure.helper.ts';
import {
  CLONE_TIMEOUT_MS,
  COMMAND_TIMEOUT_MS,
  GH_LOGGED_OUT_EXIT_CODE,
  GH_LOGGED_OUT_MESSAGE,
  GH_MISSING_MESSAGE,
  GITHUB_TIMEOUT_MS,
  TOO_LONG_MESSAGE,
  UNATTENDED_VARIABLES
} from './project.constants.ts';

const viewSchema = z.object({ nameWithOwner: z.string(), viewerPermission: z.string().nullable() });
const pullRequestSchema = z
  .object({
    number: z.int(),
    html_url: z.string(),
    state: z.enum(['open', 'closed']),
    draft: z.boolean().optional(),
    merged_at: z.string().nullable()
  })
  .transform(({ number, html_url: url, state, draft, merged_at: mergedAt }): GithubPullRequest => {
    if (state === 'closed') {
      return { number, url, state: mergedAt === null ? 'closed' : 'merged' };
    }
    return { number, url, state: draft === true ? 'draft' : 'ready' };
  });
const refusalSchema = z.object({ errors: z.array(z.object({ message: z.string() })).min(1) });
const MAY_PUSH = ['ADMIN', 'MAINTAIN', 'WRITE'];

/** A repository on GitHub, as the login of this machine sees it. */
export interface GithubRepository {
  /** Its `owner/name`, in the case GitHub has it in. */
  readonly name: string;
  readonly canPush: boolean;
}

/** A pull request, and how far it is. */
export interface GithubPullRequest {
  readonly number: number;
  /** Its page. */
  readonly url: string;
  readonly state: PullRequestState;
}

/** A pull request to open: from which branch into which, and what it says. */
export interface NewPullRequest {
  readonly branch: string;
  readonly base: string;
  readonly title: string;
  readonly body: string;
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

  /** The open pull request of a branch of the repository, or `null` when there is none. */
  async findPullRequest(name: string, branch: string): Promise<GithubPullRequest | null> {
    const [owner = ''] = name.split('/');
    const query = new URLSearchParams({ state: 'open', head: `${owner}:${branch}` }).toString();
    const written = await this.#api([`repos/${name}/pulls?${query}`]);
    const [found] = pullRequestSchema.array().parse(JSON.parse(written));
    return found ?? null;
  }

  /** A pull request of the repository, as it is by now. */
  async readPullRequest(name: string, number: number): Promise<GithubPullRequest> {
    const written = await this.#api([`repos/${name}/pulls/${String(number)}`]);
    return pullRequestSchema.parse(JSON.parse(written));
  }

  /** Opens a pull request from a branch that is pushed. Throws `ConflictError`, which says why, when GitHub refuses it. */
  async openPullRequest(name: string, { branch, base, title, body }: NewPullRequest): Promise<GithubPullRequest> {
    // What it says is read from the input, so that none of it is taken for something else.
    const written = await this.#api(
      ['--method', 'POST', `repos/${name}/pulls`, '--input', '-'],
      JSON.stringify({ title, body, base, head: branch })
    );
    return pullRequestSchema.parse(JSON.parse(written));
  }

  /** What GitHub's API answers. */
  async #api(args: readonly string[], input?: string): Promise<string> {
    const { exitCode, stdout, stderr } = await this.#run(['api', ...args], AbortSignal.timeout(GITHUB_TIMEOUT_MS), input);
    if (exitCode === 0) {
      return stdout;
    }
    // Why it refuses is in its answer, and in short beside it.
    const { data: refusal } = z
      .string()
      .transform((text, context): unknown => {
        try {
          return JSON.parse(text);
        } catch {
          context.addIssue('Not JSON');
          return z.NEVER;
        }
      })
      .pipe(refusalSchema)
      .safeParse(stdout);
    throw new ConflictError(`GitHub refused: ${refusal?.errors.map(({ message }) => message).join('. ') ?? failureOf(stderr)}`);
  }

  async #run(args: readonly string[], signal: AbortSignal, input?: string): Promise<CommandResult> {
    try {
      const result = await runCommand(this.#gh, args, { env: { ...process.env, ...UNATTENDED_VARIABLES }, input, signal });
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
