/** The folder all environments are in, each in one of its own. */
export interface Workspace {
  /** Makes the folder of a new environment. False when there is something by that name already. */
  create(folder: string): boolean;
  /** Takes back a folder that `create` made, while nothing is in it. */
  remove(folder: string): void;
  /**
   * Where threads work that have no working copy, as they are from before each had one: in a folder that those of the environment share,
   * or, from before there were environments, in the workspace itself.
   */
  openShared(folder: string | null): string;
  /** The base clone of a repository, out of reach of every agent. */
  basePath(folder: string, repository: string): string;
  /** A working copy: a folder of one thread's own, in which each repository has a folder. */
  copyPath(folder: string, id: string): string;
  /** One without repositories, made when it is not there yet. */
  openEmptyCopy(folder: string, id: string): string;
  /** How many files and folders are in a working copy besides these, and what the agents' own programs leave there. */
  countOthers(folder: string, id: string, known: readonly string[]): Promise<number>;
  /** Removes a working copy, if it is there. */
  removeCopy(folder: string, id: string): Promise<void>;
}
