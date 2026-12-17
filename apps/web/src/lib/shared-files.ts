import type { Environment, Thread } from '@cortex/protocol';

/** The other threads whose agents work in the same files as this one's. */
export function sharersOf({ id, workingCopyId }: Thread, threads: readonly Thread[]): readonly Thread[] {
  return workingCopyId === null ? [] : threads.filter((other) => other.id !== id && other.workingCopyId === workingCopyId);
}

/** A branch that threads are on already: one that picks it shares their files. */
export interface OpenBranch {
  readonly name: string;
  readonly threads: readonly Thread[];
}

/** The open branches of an environment. Not the main ones, where every thread has files of its own. */
export function openBranchesOf({ id, repositories }: Environment, threads: readonly Thread[]): readonly OpenBranch[] {
  const isOwn = (branch: string | null): branch is string =>
    // With several repositories on different branches there is no one name to pick.
    branch !== null && !branch.includes(',') && !repositories.some(({ mainBranch }) => mainBranch === branch);
  const open = threads.filter(
    ({ environment, workingCopyId, branch }) => environment?.id === id && workingCopyId !== null && isOwn(branch)
  );
  const names = [...new Set(open.map(({ branch }) => branch).filter(isOwn))].toSorted();
  return names.map((name) => ({ name, threads: open.filter(({ branch }) => branch === name) }));
}

/** The agents of threads, each once. */
export function agentNamesOf(threads: readonly Thread[]): string {
  return [...new Set(threads.map(({ agent }) => agent.name))].join(', ');
}

/** What a thread says while its agent waits for those of others, by their ids: one that was just made may not be in the list yet. */
export function waitText(waitingFor: readonly string[], threads: readonly Thread[]): string {
  const known = threads.filter(({ id }) => waitingFor.includes(id)).map(({ agent, title }) => `${agent.name} in “${title}”`);
  return `Waiting for ${known.length === 0 ? 'another agent' : known.join(' and ')}...`;
}
