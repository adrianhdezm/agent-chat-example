import type { GitHubStatus, UnsavedWork } from '@cortex/protocol';

import type { GitHub } from '../../src/models/github.model.ts';
import type { Repositories } from '../../src/models/repositories.model.ts';
import type { ScriptRunner } from '../../src/models/script-runner.model.ts';
import type { Workspace } from '../../src/models/workspace.model.ts';
import { WorkingCopyRegistry } from '../../src/real-time/working-copy-registry.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import type { TestDb } from './test-db.ts';

/** GitHub, git and a shell that are none: what they answer is set by the test, and what they were asked is kept. */
export class FakePlaces {
  readonly removed: string[] = [];
  /** How many files each working copy has outside its repositories. */
  readonly otherFiles = { count: 0 };
  /** The copies made, each with the branch it started on. */
  readonly copied: { to: string; branch: string }[] = [];
  readonly scripts: { script: string; cwd: string; variables: Readonly<Record<string, string>> }[] = [];
  /** The repositories on GitHub, with their branches besides `main`. */
  gitHubRepositories = new Map<string, string[]>([
    ['me/app', ['feat/one']],
    ['me/docs', []],
    ['you/app', []],
    ['github.example.com/me/app', ['fix/two']]
  ]);
  gitHubStatus: GitHubStatus = { status: 'ready', account: 'me' };
  branch: string | null = 'main';
  unsaved: Omit<UnsavedWork, 'otherFiles'> = { changedFiles: 0, unpushedCommits: 0 };
  scriptResult = { isOk: true, output: '' };
  /** Held back until the test lets it go, when set. */
  scriptGate: Promise<void> | undefined;

  readonly workspace: Workspace = fakeWorkspace(new Set(), this.removed, this.otherFiles);

  readonly gitHub: GitHub = {
    status: () => Promise.resolve(this.gitHubStatus),
    repository: (fullName) => {
      const name = [...this.gitHubRepositories.keys()].find((known) => known === fullName.toLowerCase());
      return Promise.resolve(name === undefined ? undefined : { fullName: name, mainBranch: 'main', canPush: !name.startsWith('you/') });
    },
    branches: (fullName) => Promise.resolve(['main', ...(this.gitHubRepositories.get(fullName) ?? [])])
  };

  readonly repositories: Repositories = {
    clone: () => Promise.resolve(),
    update: () => Promise.resolve(),
    hasBranch: (at, branch) => {
      const found = [...this.gitHubRepositories].some(
        ([name, branches]) => at.endsWith(name.slice(name.lastIndexOf('/'))) && branches.includes(branch)
      );
      return Promise.resolve(found);
    },
    copy: ({ to, branch }) => {
      this.copied.push({ to, branch });
      this.branch = branch;
      return Promise.resolve();
    },
    branchOf: () => Promise.resolve(this.branch),
    unsavedWork: () => Promise.resolve(this.unsaved)
  };

  readonly scriptRunner: ScriptRunner = {
    run: async ({ script, cwd, variables, signal }) => {
      this.scripts.push({ script, cwd, variables });
      await this.scriptGate;
      return signal?.aborted === true ? { isOk: false, output: 'Stopped.' } : this.scriptResult;
    }
  };

  /** What a thread needs of them, for the database of a test. */
  for(daos: TestDb): { workspace: Workspace; workingCopyRegistry: WorkingCopyRegistry } {
    return { workspace: this.workspace, workingCopyRegistry: new WorkingCopyRegistry(daos, this) };
  }
}
