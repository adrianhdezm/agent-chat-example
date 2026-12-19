import { SLOW_WORDS } from './utils/model-script.ts';
import { AGENTS, expect, main, queued, say, startThread, test, unique } from './utils/test.ts';

const WHOLE_REPLY = SLOW_WORDS.join(' ');

test.describe('threads', () => {
  for (const agent of AGENTS) {
    test(`shows a reply as ${agent} writes it, also after leaving the thread, and keeps it`, async ({ page }) => {
      const message = unique('Write slowly');
      await startThread(page, agent);
      await say(page, message);
      await expect(main(page)).toContainText('word3 ');

      await page.getByRole('link', { name: 'Environments' }).click();
      await expect(page.getByRole('heading', { name: 'Environments' })).toBeVisible();
      await expect(page.getByRole('button', { name: message, exact: true })).toHaveAttribute('title', 'The agent is working');
      await page.goBack();

      await expect(main(page)).toContainText('word1 word2 word3');
      await expect(main(page).getByText('word1 ')).not.toContainText('word40');
      await expect(main(page).getByText(WHOLE_REPLY)).toHaveCount(1);
      await page.reload();
      await expect(main(page).getByText(WHOLE_REPLY)).toHaveCount(1);
    });

    test(`has ${agent} answer messages that waited one by one, in order, also after a reload`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'run: sleep 3');
      await expect(main(page)).toContainText('Bash');

      await say(page, 'apples');
      await say(page, 'pears');
      await expect(queued(page)).toHaveText([/apples/, /pears/]);
      await page.reload();
      await expect(queued(page)).toHaveText([/apples/, /pears/]);

      await expect(main(page)).toContainText(/The command is done.*Answer 2: apples.*Answer 3: pears/s);
      await expect(queued(page)).toHaveCount(0);
    });
  }
});
