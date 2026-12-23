import type { Page } from 'playwright/test';

import { AGENTS, expect, main, say, startThread, test } from './utils/test.ts';

/** Says each of the messages in turn, once the one before it was answered: the model numbers its answers by what it knows. */
async function sayInTurn(page: Page, ...messages: string[]): Promise<void> {
  for (const [index, message] of messages.entries()) {
    await say(page, message);
    await expect(main(page)).toContainText(`Answer ${String(index + 1)}: ${message}`);
  }
}

/** Rewinds the thread to the message of the user's of that number, from 0, and confirms it. */
async function rewindTo(page: Page, index: number): Promise<void> {
  await main(page).getByRole('button', { name: 'Rewind to here' }).nth(index).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Rewind', exact: true }).click();
}

test.describe('rewinding', () => {
  for (const agent of AGENTS) {
    test(`takes a message and what followed out of the thread, for ${agent} too, also a second time, and keeps it so`, async ({ page }) => {
      await startThread(page, agent);
      await sayInTurn(page, 'apples', 'pears', 'figs');

      await rewindTo(page, 1);
      await expect(main(page)).not.toContainText('pears');
      await expect(main(page)).toContainText('Answer 1: apples');
      await say(page, 'plums');
      await expect(main(page)).toContainText('Answer 2: plums');

      // To before a message that itself followed a rewind: the session to go back in is another by then.
      await rewindTo(page, 1);
      await expect(main(page)).not.toContainText('plums');
      await say(page, 'limes');
      await expect(main(page)).toContainText('Answer 2: limes');
      // The thread took what its two turns did, each its own: the turns that were taken out no longer count.
      await expect(main(page)).toContainText('Total: 200 tokens in, 10 out');
      await expect(main(page).getByText(/ · 100 tokens in, 5 out$/)).toHaveCount(2);

      await page.reload();
      await expect(main(page)).toContainText(/Answer 1: apples.*Answer 2: limes/s);
      await expect(main(page)).not.toContainText(/pears|figs|plums/);
      await say(page, 'kiwis');
      await expect(main(page)).toContainText('Answer 3: kiwis');
    });

    test(`has ${agent} answer an edited message in place of the one it was and of what followed, from what was said before`, async ({
      page
    }) => {
      await startThread(page, agent);
      await sayInTurn(page, 'apples', 'pears', 'figs');

      await main(page).getByRole('button', { name: 'Edit message' }).nth(1).click();
      const editor = main(page).getByRole('textbox', { name: 'Edit message' });
      await expect(editor).toHaveValue('pears');
      await editor.fill('cherries');
      await editor.press('Enter');

      await expect(main(page)).toContainText(/Answer 1: apples.*cherries.*Answer 2: cherries/s);
      await expect(main(page)).not.toContainText(/pears|figs/);
      await say(page, 'limes');
      await expect(main(page)).toContainText('Answer 3: limes');
    });

    test(`starts ${agent}'s thread again from its first message when that one is edited, under a title from the new one`, async ({
      page
    }) => {
      await startThread(page, agent);
      await sayInTurn(page, 'apples', 'pears');

      await main(page).getByRole('button', { name: 'Edit message' }).first().click();
      const editor = main(page).getByRole('textbox', { name: 'Edit message' });
      await editor.fill('oranges');
      await editor.press('Enter');

      await expect(main(page)).toContainText('Answer 1: oranges');
      await expect(main(page)).not.toContainText(/apples|pears/);
      await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('oranges');
    });
  }
});
