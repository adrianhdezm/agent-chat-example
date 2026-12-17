/** The folder all environments are in, each in one of its own. */
export interface Workspace {
  /** Makes the folder of a new environment. False when there is something by that name already. */
  create(folder: string): boolean;
  /** Takes back a folder that `create` made, while nothing is in it. */
  remove(folder: string): void;
  /** Where the agents of an environment work; of a thread from before there were environments, in the workspace itself. */
  open(folder: string | null): string;
  /** The base clone of a repository, out of reach of every agent. */
  basePath(folder: string, repository: string): string;
  /** A working copy, with a folder for each repository. */
  copyPath(folder: string, id: string): string;
  /** Removes a working copy, if it is there. */
  removeCopy(folder: string, id: string): Promise<void>;
  /** The only folder that the agent of a thread can write in when it cannot change files; in the workspace itself without an environment. */
  openNotes(folder: string | null, threadId: string): string;
  /** Removes that folder, if it is there. */
  removeNotes(folder: string | null, threadId: string): Promise<void>;
}
