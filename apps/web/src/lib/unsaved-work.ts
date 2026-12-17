import type { UnsavedWork } from '@cortex/protocol';

function countOf(count: number, one: string, many: string): string[] {
  return count === 0 ? [] : [`${String(count)} ${count === 1 ? one : many}`];
}

const inWords = new Intl.ListFormat('en');

/** What would be lost with a thread, for who is about to delete it; undefined when that is nothing. */
export function warningOf({ otherFiles, changedFiles, unpushedCommits }: UnsavedWork): string | undefined {
  const lost = [
    ...countOf(otherFiles, 'file or folder that is nowhere else', 'files or folders that are nowhere else'),
    ...countOf(changedFiles, 'changed file that is not committed', 'changed files that are not committed'),
    ...countOf(unpushedCommits, 'commit that is not on GitHub', 'commits that are not on GitHub')
  ];
  return lost.length === 0 ? undefined : `Its files go too, with ${inWords.format(lost)}.`;
}
