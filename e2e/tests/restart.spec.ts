import { AGENTS, expect, main, say, startThread, test } from './utils/test.ts';

test.describe('restart', () => {
  for (const agent of AGENTS) {
    test(`goes on with a thread, which ${agent} still knows, once the server is back`, async ({ app, page }) => {
      await startThread(page, agent);
      await say(page, 'apples');
      await expect(main(page)).toContainText('Answer 1: apples');

      await app.stop();
      await expect(main(page)).toContainText('Disconnected');
      await page.getByRole('textbox', { name: 'Message' }).fill('pears');
      await app.start();
      await expect(main(page)).toContainText('Connected');
      await page.getByRole('textbox', { name: 'Message' }).press('Enter');

      await expect(main(page)).toContainText(/Answer 1: apples.*Answer 2: pears/s);
    });
  }
});
