import { AGENTS, expect, main, openRow, queued, say, startThread, test } from './utils/test.ts';

test.describe('messages that wait', () => {
  for (const agent of AGENTS) {
    test(`has ${agent} read one that is sent now within the turn it is on, also after a reload`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'run: sleep 4');
      await expect(main(page)).toContainText('Bash');
      await say(page, 'apples');
      await expect(queued(page)).toHaveCount(1);

      await queued(page).getByRole('button', { name: 'Send now' }).click();
      await expect(queued(page)).toHaveCount(0);

      // One answer, to both: left to wait, the command would have had an answer of its own first.
      await expect(main(page)).toContainText(/run: sleep 4.*apples.*Answer 2: .*apples/s);
      await expect(openRow(page)).toHaveAttribute('title', 'Waiting for you');
      await expect(main(page)).not.toContainText('The command is done');
      await page.reload();
      await expect(main(page)).toContainText(/run: sleep 4.*apples.*Answer 2: .*apples/s);
      await expect(main(page)).not.toContainText('The command is done');
    });

    test(`has one that is sent now while ${agent} writes start the next turn, before the others`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'Write slowly');
      await expect(main(page)).toContainText('word3 ');
      await say(page, 'apples');
      await say(page, 'pears');
      await expect(queued(page)).toHaveText([/apples.*Queued/, /pears.*Queued/]);

      await queued(page).nth(1).getByRole('button', { name: 'Send now' }).click();
      await expect(queued(page)).toHaveText([/pears.*Up next/, /apples.*Queued/]);

      await expect(main(page)).toContainText(/word40.*Answer 2: pears.*Answer 3: apples/s);
      await expect(queued(page)).toHaveCount(0);
    });
  }

  test('takes one out of the queue, and has another edited in the message box without losing the draft there', async ({ page }) => {
    const box = page.getByRole('textbox', { name: 'Message' });
    await startThread(page, 'Claude');
    await say(page, 'run: sleep 4');
    await expect(main(page)).toContainText('Bash');
    await say(page, 'apples');
    await say(page, 'pears');
    await expect(queued(page)).toHaveCount(2);
    await box.fill('my draft');

    await queued(page).nth(0).getByRole('button', { name: 'Remove queued message' }).click();
    await expect(queued(page)).toHaveText([/pears/]);
    await queued(page).getByRole('button', { name: 'Edit queued message' }).click();
    await expect(queued(page)).toHaveCount(0);
    await expect(box).toHaveValue('pears');
    await box.fill('plums');
    await box.press('Enter');

    await expect(box).toHaveValue('my draft');
    await expect(main(page)).toContainText(/The command is done.*Answer 2: plums/s);
    await expect(main(page)).not.toContainText('Answer 3');
  });
});
