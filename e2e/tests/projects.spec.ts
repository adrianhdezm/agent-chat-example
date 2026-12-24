import { expect, main, openRow, say, test, unique } from './utils/test.ts';

test.describe('projects', () => {
  test('keeps a thread in the project it was started in, and deletes it with the project, in another tab too', async ({
    context,
    page,
    app
  }) => {
    const project = unique('Webshop');
    const file = `${unique('stock')}.txt`;
    await page.goto('/');
    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill(project);
    await page.getByRole('button', { name: 'Create' }).click();
    const inProject = (tab: typeof page) =>
      tab
        .getByRole('navigation', { name: 'Projects' })
        .getByRole('listitem')
        .filter({ has: tab.getByRole('button', { name: project, exact: true }) });

    // A thread in it, whose agent leaves a file.
    await inProject(page).hover();
    await page.getByRole('button', { name: `New thread in ${project}` }).click();
    await say(page, `run: echo plums > ${file}`);
    await expect(main(page)).toContainText('The command is done.');
    expect(app.readFromThread(file)).toContain('plums');
    await expect(openRow(page)).toHaveCount(0);

    // It is there for another tab, as it was saved.
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(inProject(other).locator('[aria-current=true]')).toBeVisible();

    await inProject(page).getByRole('button', { name: project, exact: true }).hover();
    await page.getByRole('button', { name: `Actions for ${project}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('its 1 thread');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

    for (const tab of [page, other]) {
      await expect(tab.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
      await expect(inProject(tab)).toHaveCount(0);
    }
    await expect.poll(() => app.readFromThread(file)).toBe('');
  });
});
