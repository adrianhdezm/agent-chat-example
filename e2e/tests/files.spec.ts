import { AGENTS, expect, main, openRow, startThread, test, unique } from './utils/test.ts';

/** A picture of one pixel. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test.describe('files', () => {
  for (const agent of AGENTS) {
    test(`gives ${agent} the files of a message to read, shows them also after a reload, and deletes them with the thread`, async ({
      app,
      page
    }) => {
      // Arrange
      const [apples, pears, plums] = [unique('apples'), unique('pears'), unique('plums')];
      const attached = page.getByRole('list', { name: 'Attached files' });
      const box = page.getByRole('textbox', { name: 'Message' });
      await startThread(page, agent);

      // Act: several at once, one of which is taken out again.
      await page.getByLabel('Files to attach').setInputFiles([
        { name: 'my apples.txt', mimeType: 'text/plain', buffer: Buffer.from(apples) },
        { name: 'plums.txt', mimeType: 'text/plain', buffer: Buffer.from(plums) },
        { name: 'pears.txt', mimeType: 'text/plain', buffer: Buffer.from(pears) },
        { name: 'pixel.png', mimeType: 'image/png', buffer: PIXEL }
      ]);
      await expect(attached.getByRole('link')).toHaveCount(3);
      await expect.poll(() => app.filesWith(plums)).toHaveLength(1);
      await attached.getByRole('button', { name: 'Remove plums.txt' }).click();
      // Read again from the start when a file goes while they are read.
      await expect(() => {
        expect(app.filesWith(plums)).toEqual([]);
      }).toPass();
      await box.fill('read the files');
      // The draft is kept with its files, also over a reload.
      await page.reload();
      await expect(attached.getByRole('listitem')).toHaveCount(3);
      await expect(box).toHaveValue('read the files');
      await box.press('Enter');

      // Assert
      await expect(attached).toHaveCount(0);
      await expect.poll(() => app.readFromThread('read.txt')).toContain(`${apples}${pears}`);
      await expect(main(page)).toContainText('The command is done');
      await expect(openRow(page)).toHaveAttribute('title', 'Waiting for you');
      await page.reload();
      await main(page).getByRole('button', { name: '3 files' }).click();
      const files = page.getByRole('list', { name: 'Files' });
      await expect(files.getByRole('listitem')).toHaveCount(3);
      const download = page.waitForEvent('download');
      await files.getByRole('link', { name: 'Download my apples.txt' }).click();
      expect((await download).suggestedFilename()).toBe('my apples.txt');
      await files.getByRole('button', { name: 'Preview pixel.png' }).click();
      const preview = page.getByRole('dialog', { name: '3 files' }).getByRole('img', { name: 'pixel.png' });
      await expect(preview).toHaveJSProperty('naturalWidth', 1);
      await page.keyboard.press('Escape');
      await expect(preview).toHaveCount(0);

      await openRow(page).locator('..').getByRole('button').last().click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(() => {
        expect(app.filesWith(apples)).toEqual([]);
      }).toPass();
    });
  }
});
