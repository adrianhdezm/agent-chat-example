import type { Project } from '@cortex/protocol';

/** What is lost when a project is deleted, in words. `threads` is how many it has; null when that is not known. */
export function describeLoss({ name }: Pick<Project, 'name'>, threads: number | null): string {
  if (threads === 0) {
    return `“${name}” has no threads. It will be gone for good.`;
  }
  if (threads === 1) {
    return `“${name}” and its 1 thread, all that was said in it and the files its agent made will be gone for good.`;
  }
  const count = threads === null ? '' : `${String(threads)} `;
  return `“${name}” and its ${count}threads, all that was said in them and the files their agents made will be gone for good.`;
}
