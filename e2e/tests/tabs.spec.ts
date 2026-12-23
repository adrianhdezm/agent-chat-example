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

  test('shows a thread by the title it is given in another tab, and keeps it', async ({ context, page }) => {
    const title = unique('Orchard');
    await startThread(page, 'Claude');
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(other.getByRole('heading', { name: 'New Thread' })).toBeVisible();

    await openRow(page).hover();
    // Other threads of this worker can be untitled too: the row is found by being the open one.
    const row = page.getByRole('listitem').filter({ has: page.locator('[aria-current=true]') });
    await row.getByRole('button', { name: 'Actions for New Thread' }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await page.getByRole('textbox', { name: 'Rename New Thread' }).fill(title);
    await page.keyboard.press('Enter');

    await expect(other.getByRole('heading', { name: title })).toBeVisible();
    await expect(openRow(other)).toHaveText(title);
    await page.reload();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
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
    await page.getByRole('button', { name: `Actions for ${message}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

    await expect(other.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
    await expect(other).toHaveURL(/#\/$/);
    await expect(other.getByRole('button', { name: message, exact: true })).toHaveCount(0);
  });
});
