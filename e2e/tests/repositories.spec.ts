import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { AGENTS, expect, main, say, test, unique } from './utils/test.ts';

function git(folder: string, ...args: string[]): string {
  const settings = ['user.name=Test', 'user.email=test@example.com', 'init.defaultBranch=main'].flatMap((setting) => ['-c', setting]);
  return execFileSync('git', [...settings, '-C', folder, ...args], { encoding: 'utf8' }).trimEnd();
}

test.describe('repositories', () => {
  for (const agent of AGENTS) {
    test(`gives a thread of ${agent}'s a worktree it can change and not commit in, shows what it changed, keeps the login of GitHub from it, and takes it away with the thread`, async ({
      page,
      app
    }, testInfo) => {
      // Not in a temporary folder: agents can write there, so no repository can be connected from one.
      const folder = testInfo.outputPath('api');
      mkdirSync(folder, { recursive: true });
      git(folder, 'init', '--quiet');
      writeFileSync(path.join(folder, 'README.md'), 'An API\n');
      git(folder, 'add', '.');
      git(folder, 'commit', '--quiet', '-m', 'Begin');
      const project = unique('Webshop');
      const file = `${unique('seen')}.txt`;

      // Connected to the project.
      await page.goto('/');
      await page.getByRole('button', { name: 'New project' }).click();
      await page.getByRole('textbox', { name: 'Name' }).fill(project);
      await page.getByRole('button', { name: 'Create' }).click();
      await page.getByRole('button', { name: project, exact: true }).hover();
      await page.getByRole('button', { name: `Actions for ${project}` }).click();
      await page.getByRole('menuitem', { name: 'Repositories' }).click();
      await page.getByRole('button', { name: 'Connect a repository' }).click();
      const dialog = page.getByRole('dialog', { name: 'Connect a repository' });
      await dialog.getByRole('radio', { name: 'Local folder' }).click();
      await dialog.getByRole('textbox', { name: 'Folder' }).fill(path.dirname(folder));
      await dialog.getByRole('button', { name: 'Browse for Folder' }).click();
      const chooser = page.getByRole('dialog', { name: 'Choose a folder' });
      await chooser.getByRole('button', { name: 'api Git' }).click();
      await expect(chooser.getByRole('status')).toHaveText(folder);
      await chooser.getByRole('button', { name: 'Choose this folder' }).click();
      await dialog.getByRole('textbox', { name: 'Setup command' }).fill('echo "by $PWD" > setup.log');
      await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect(page.getByRole('dialog', { name: `Repositories of ${project}` }).getByRole('listitem')).toContainText('main');
      await page.keyboard.press('Escape');

      // A thread in it.
      await page.getByRole('button', { name: project, exact: true }).hover();
      await page.getByRole('button', { name: `New thread in ${project}` }).click();
      await expect(main(page)).toContainText('a fresh worktree of api');
      await page.getByRole('combobox', { name: 'Agent' }).click();
      await page.getByRole('option', { name: agent, exact: true }).click();
      const inRepository = 'cd api && echo changed >> README.md && git log --format=%s && git status --short && cut -c1-4 setup.log';
      await say(
        page,
        `run: (${inRepository}; git commit -qam Mine || echo refused; cat "$GH_CONFIG_DIR/hosts.yml" || echo private) > ${file} 2>/dev/null`
      );
      await expect(main(page)).toContainText('The command is done.');

      expect(app.readFromThread(file)).toBe('Begin\n M README.md\n?? setup.log\nby /\nrefused\nprivate\n');
      expect(readFileSync(path.join(folder, 'README.md'), 'utf8')).toBe('An API\n');

      // What it changed is beside the thread.
      await page.getByRole('button', { name: '2 files' }).click();
      const changes = page.getByRole('complementary', { name: 'Changes' }).getByRole('region', { name: 'api' });
      await expect(changes.getByRole('listitem').filter({ hasText: 'README.md' })).toContainText('changed');
      await expect(changes.getByRole('button', { name: 'setup.log New' })).toBeVisible();
      await page.getByRole('button', { name: 'Close the changes' }).click();
      expect(git(folder, 'status', '--porcelain')).toBe('');
      expect(git(folder, 'branch', '--list', 'cortex/*')).not.toBe('');

      // Gone with the project, but for the repository.
      await page.getByRole('button', { name: project, exact: true }).hover();
      await page.getByRole('button', { name: `Actions for ${project}` }).click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect.poll(() => git(folder, 'branch', '--list', 'cortex/*')).toBe('');
      expect(existsSync(path.join(folder, 'README.md'))).toBe(true);
    });
  }
});
