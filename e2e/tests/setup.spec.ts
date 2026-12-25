import { expect, main, test } from './utils/test.ts';

test.describe('setup', () => {
  test.afterEach(async ({ app }) => {
    await app.stop();
    app.logOutCodex();
    await app.start();
  });

  test('opens on how to set up an agent while there is no login, and goes on by itself once there is one', async ({ app, page }) => {
    await app.stop();
    await app.start({ withKeys: false });
    await page.goto('/');
    await expect(main(page).getByRole('region', { name: 'Claude' })).toContainText('Not set up');
    await expect(main(page).getByRole('region', { name: 'Codex' })).toContainText('Not set up');

    app.logInCodex();
    await expect(main(page).getByRole('region')).toHaveCount(0);

    await page.getByLabel('New Thread', { exact: true }).click();
    await page.getByRole('combobox', { name: 'Agent' }).click();
    await expect(page.getByRole('option', { name: 'Codex', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: /^Claude/ })).toHaveCount(0);
  });
});
