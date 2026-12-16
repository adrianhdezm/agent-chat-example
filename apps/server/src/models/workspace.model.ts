/** The folder all environments are in, each in one of its own. */
export interface Workspace {
  /** Makes the folder of a new environment. False when there is something by that name already. */
  create(folder: string): boolean;
  /** Takes back a folder that `create` made, while nothing is in it. */
  remove(folder: string): void;
  /** Where the agents of an environment work; of a thread from before there were environments, in the workspace itself. */
  open(folder: string | null): string;
}
