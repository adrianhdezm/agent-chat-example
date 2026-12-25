import { setTimeout as sleep } from 'node:timers/promises';

import { AGENTS, expect, main, openRow, queued, say, startThread, test, unique } from './utils/test.ts';

/** Writes a line to a file every fifth of a second, for half a minute: the file says whether the command still runs. */
const tickTo = (file: string) => `for i in $(seq 150); do echo tick >> ${file}; sleep 0.2; done`;

test.describe('stop', () => {
  for (const agent of AGENTS) {
    test(`ends a reply as ${agent} writes it, keeps what it wrote and the draft, and goes on`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'Write slowly');
      await expect(main(page)).toContainText('word3 ');
      const input = page.getByRole('textbox', { name: 'Message' });
      await input.fill('apples');

      await page.getByRole('button', { name: 'Stop' }).click();
      await expect(main(page)).toContainText('Stopped');
      await input.press('Enter');
      await expect(main(page)).toContainText(/Answer \d: apples/);

      await page.reload();
      await expect(main(page)).toContainText(/word1 word2 word3.*Stopped.*Answer \d: apples/s);
      await expect(main(page)).not.toContainText('word40');
    });

    test(`ends the command ${agent} runs, and gives a message that waited its turn`, async ({ app, page }) => {
      const file = unique('ticks');
      await startThread(page, agent);
      await say(page, `run: ${tickTo(file)}`);
      await expect.poll(() => app.readFromThread(file)).toContain('tick');
      await say(page, 'apples');
      await expect(queued(page)).toHaveCount(1);

      await page.getByRole('textbox', { name: 'Message' }).press('Escape');
      await expect(main(page)).toContainText(/Stopped.*Answer \d: apples/s);

      const ticks = app.readFromThread(file);
      await sleep(1000);
      expect(app.readFromThread(file)).toBe(ticks);
      await expect(openRow(page)).toHaveAttribute('title', 'Waiting for you');
    });

    test(`ends the command ${agent} left running in the turn, and starts no other turn`, async ({ app, page }) => {
      const file = unique('ticks');
      await startThread(page, agent);
      await say(page, `leave running: ${tickTo(file)} # then write slowly`);
      await expect(main(page)).toContainText('word3 ');
      await expect.poll(() => app.readFromThread(file)).toContain('tick');

      await page.getByRole('button', { name: 'Stop' }).click();
      await expect(main(page)).toContainText('Stopped');

      const ticks = app.readFromThread(file);
      await sleep(1000);
      expect(app.readFromThread(file)).toBe(ticks);
      await expect(openRow(page)).toHaveAttribute('title', 'Waiting for you');
      await expect(main(page)).not.toContainText('word40');
    });
  }

  test('leaves a thread free once a command that Codex left running has ended', async ({ app, page }) => {
    const file = unique('over');
    await startThread(page, 'Codex');
    await say(page, `leave running: sleep 3; echo over > ${file}`);
    await expect(main(page)).toContainText('The command is done');
    expect(app.readFromThread(file)).toBe('');

    await expect.poll(() => app.readFromThread(file)).toContain('over');
    // Codex says so a moment after.
    await sleep(500);

    await expect(openRow(page)).toHaveAttribute('title', 'Waiting for you');
    await say(page, 'apples');
    await expect(main(page)).toContainText('Answer 2: apples');
  });
});
