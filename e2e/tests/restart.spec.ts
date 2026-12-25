import { AGENTS, expect, main, say, startThread, test } from './utils/test.ts';

test.describe('restart', () => {
  for (const agent of AGENTS) {
    test(`goes on with a thread, which ${agent} still knows, once the server is back`, async ({ app, page }) => {
      const connection = page.getByRole('status').filter({ hasText: /^(Claude: Connected|Disconnected)/ });
      await startThread(page, agent);
      await say(page, 'apples');
      await expect(main(page)).toContainText('Answer 1: apples');

      await app.stop();
      await expect(connection).toHaveText('Disconnected');
      await page.getByRole('textbox', { name: 'Message' }).fill('pears');
      await app.start();
      await expect(connection).toHaveText('Claude: Connected. Codex: Connected.');
      await page.getByRole('textbox', { name: 'Message' }).press('Enter');

      await expect(main(page)).toContainText(/Answer 1: apples.*Answer 2: pears/s);
    });

    test(`tries a turn of ${agent} again that the server stopped in, in its place`, async ({ app, page }) => {
      await startThread(page, agent);
      await say(page, 'apples');
      await expect(main(page)).toContainText('Answer 1: apples');
      await say(page, 'Write slowly');
      await expect(main(page)).toContainText('word3 ');

      await app.stop();
      await app.start();
      await expect(main(page)).toContainText('Interrupted');
      await page.getByRole('button', { name: 'Retry' }).click();

      await expect(main(page)).toContainText(/Answer 1: apples.*Write slowly.*word40/s);
      await expect(main(page)).not.toContainText('Interrupted');
      await expect(main(page).getByText('Write slowly')).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    });
  }
});
