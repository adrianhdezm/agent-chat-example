import { expect, main, openRow, say, startThread, test, unique } from './utils/test.ts';

test.describe('tabs', () => {
  test('shows an agent in one tab as it is made, changed and deleted in another', async ({ context, page }) => {
    const [name, newName] = [unique('Reviewer'), unique('Proofreader')];
    const other = await context.newPage();
    await page.goto('/#/agents');
    await other.goto('/#/agents');

    await page.getByRole('button', { name: 'New agent' }).click();
    await page.getByLabel('Name').fill(name);
    await page.getByRole('button', { name: 'Create' }).click();
    await main(other).getByRole('link', { name }).click();
    await expect(other.getByRole('heading', { name })).toBeVisible();

    await main(page).getByRole('link', { name }).click();
    await page.getByLabel('Name').fill(newName);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(other.getByRole('heading', { name: newName })).toBeVisible();

    await page.getByRole('button', { name: 'Delete agent' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(other).toHaveURL(/#\/agents$/);
    await expect(main(other).getByRole('link', { name: newName })).toHaveCount(0);
  });

  test('closes a thread that is deleted in another tab', async ({ context, page }) => {
    const message = unique('plums');
    await startThread(page, 'Claude');
    await say(page, message);
    await expect(main(page)).toContainText(`Answer 1: ${message}`);
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(main(other)).toContainText(`Answer 1: ${message}`);

    await openRow(page).hover();
    await page.getByRole('button', { name: `Delete ${message}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

    await expect(other.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
    await expect(other).toHaveURL(/#\/$/);
    await expect(other.getByRole('button', { name: message, exact: true })).toHaveCount(0);
  });
});
