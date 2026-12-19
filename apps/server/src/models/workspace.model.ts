/** The folder all threads work in, each in one of its own, named for its id. */
export interface Workspace {
  /** The folder of a thread, made when it is not there yet. It never changes: an agent is kept by where it worked. */
  open(threadId: string): string;
  /** Removes the folder of a thread with all that is in it, if it is there. */
  remove(threadId: string): Promise<void>;
}
