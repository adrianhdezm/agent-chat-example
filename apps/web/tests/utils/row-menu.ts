import { page } from 'vitest/browser';

/** Picks what to do with a thread or a project from the menu at the end of its row in the sidebar. */
export async function pickForRow(name: string, item: 'Open project' | 'Rename' | 'Repositories' | 'Delete'): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}
