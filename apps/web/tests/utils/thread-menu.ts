import { page } from 'vitest/browser';

/** Picks what to do with a thread from the menu at the end of its row in the sidebar. */
export async function pickForThread(title: string, item: 'Rename' | 'Delete'): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${title}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}
