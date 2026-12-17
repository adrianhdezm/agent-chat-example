import type { UnsavedWork } from '@cortex/protocol';

interface Stoppable {
  readonly signal?: AbortSignal | undefined;
}

/** The repositories of environments on this machine: base clones, which nobody works in, and the copies made from them. */
export interface Repositories {
  /** Clones a repository from GitHub into the folder `to`. Nothing when it is there already. */
  clone(options: { readonly fullName: string; readonly to: string } & Stoppable): Promise<void>;
  /** Brings a base clone up to date with GitHub. */
  update(options: { readonly fullName: string; readonly at: string } & Stoppable): Promise<void>;
  hasBranch(at: string, branch: string): Promise<boolean>;
  /** Makes a copy of a base clone to work in, on a branch, which pushes to GitHub. */
  copy(
    options: { readonly fullName: string; readonly from: string; readonly to: string; readonly branch: string } & Stoppable
  ): Promise<void>;
  /** The branch a copy is on; null when it is on none. */
  branchOf(at: string): Promise<string | null>;
  /** What would be lost with a copy. */
  unsavedWork(at: string): Promise<Omit<UnsavedWork, 'otherFiles'>>;
}
