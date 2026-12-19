import type { Workspace } from '../../src/models/workspace.model.ts';
import { WorkingCopyRegistry } from '../../src/real-time/working-copy-registry.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import type { TestDb } from './test-db.ts';

/** Where threads work, without a disk. */
export class FakePlaces {
  /** The folders of threads that were removed. */
  readonly removed: string[] = [];
  readonly workspace: Workspace = fakeWorkspace(new Set(), this.removed);

  /** What a thread needs of them, for the database of a test. */
  for(daos: TestDb): { workspace: Workspace; workingCopyRegistry: WorkingCopyRegistry } {
    return { workspace: this.workspace, workingCopyRegistry: new WorkingCopyRegistry(daos, this.workspace) };
  }
}
