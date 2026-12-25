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
    test(`gives a thread of ${agent}'s a worktree it can change, commits when it asks and not by its commands, shows both, opens a pull request once the user clicks, keeps the login of GitHub from it, and takes it away with the thread`, async ({
      page,
      app
    }, testInfo) => {
      // Not in a temporary folder: agents can write there, so no repository can be connected from one.
      const folder = testInfo.outputPath('api');
      mkdirSync(folder, { recursive: true });
      git(folder, 'init', '--quiet');
      git(folder, 'config', 'user.name', 'Ada');
      git(folder, 'config', 'user.email', 'ada@example.com');
      writeFileSync(path.join(folder, 'README.md'), 'An API\n');
      git(folder, 'add', '.');
      git(folder, 'commit', '--quiet', '-m', 'Begin');
      // GitHub is a folder, and the GitHub CLI says so.
      const github = testInfo.outputPath('github');
      git(path.dirname(folder), 'init', '--quiet', '--bare', github);
      git(folder, 'remote', 'add', 'origin', 'https://github.com/acme/api');
      git(folder, 'config', `url.${github}.insteadOf`, 'https://github.com/acme/api');
      git(folder, 'push', '--quiet', 'origin', 'main');
      const opened = { number: 7, html_url: 'https://github.com/acme/api/pull/7', state: 'open', draft: false, merged_at: null };
      const pullRequest = JSON.stringify(opened);
      app.addProgram(
        'gh',
        `case "$*" in
  'repo view'*) echo '{"nameWithOwner":"acme/api","viewerPermission":"WRITE"}' ;;
  *POST*) cat > '${github}/asked.json'; echo '${pullRequest}' | tee '${github}/pull-7.json' ;;
  *pulls/7) cat '${github}/pull-7.json' ;;
  *) echo '[]' ;;
esac
`
      );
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

      // Cortex commits for it, as the user, on the branch of the thread.
      await say(page, 'call: cortex_git commit {"repository":"api","message":"Change the readme","files":["README.md"]}');
      await expect(main(page).getByText('The command is done.')).toHaveCount(2);
      const [branch = ''] = git(folder, 'branch', '--list', '--format=%(refname:short)', 'cortex/*').split('\n');
      expect(git(folder, 'log', '--format=%an: %s', branch)).toBe('Ada: Change the readme\nTest: Begin');
      expect(git(folder, 'show', '--format=', '--name-only', branch)).toBe('README.md');
      expect(git(folder, 'log', '--format=%s', 'main')).toBe('Begin');

      // What it changed is beside the thread.
      await page.getByRole('button', { name: '2 files' }).click();
      const changes = page.getByRole('complementary', { name: 'Changes' }).getByRole('region', { name: 'api' });
      await expect(changes.getByRole('list', { name: 'Commits' })).toContainText('Change the readme');
      await expect(changes).toContainText('1 file not committed yet');
      await expect(changes.getByRole('listitem').filter({ hasText: 'README.md' })).toContainText('changed');
      await expect(changes.getByRole('button', { name: 'setup.log New' })).toBeVisible();
      await page.getByRole('button', { name: 'Close the changes' }).click();
      expect(git(folder, 'status', '--porcelain')).toBe('');
      expect(git(folder, 'branch', '--list', 'cortex/*')).not.toBe('');

      // A pull request waits for the user.
      await say(page, 'call: cortex_git propose_pull_request {"repository":"api","title":"Correct the readme","body":"It was **wrong**."}');
      expect(git(github, 'branch', '--list', '--format=%(refname:short)')).toBe('main');
      // The button was there with the commit. It has the title once the thread read what the agent proposed.
      await page.getByRole('button', { name: 'Create PR' }).hover();
      await expect(page.getByText('Pushes 1 commit to acme/api').locator('..')).toContainText('Correct the readme');
      await page.getByRole('button', { name: 'Create PR' }).click();
      const pullRequests = page.getByRole('button', { name: '#7 Ready' });
      await expect(pullRequests).toBeVisible();
      expect(git(github, 'rev-parse', branch)).toBe(git(folder, 'rev-parse', branch));
      expect(JSON.parse(readFileSync(path.join(github, 'asked.json'), 'utf8'))).toMatchObject({
        title: 'Correct the readme',
        body: 'It was **wrong**.',
        head: branch,
        base: 'main'
      });

      // Someone merges it, and the thread says so.
      const merged = JSON.stringify({ ...opened, state: 'closed', merged_at: '2026-01-01T00:00:00Z' });
      writeFileSync(path.join(github, 'pull-7.json'), merged);
      await pullRequests.click();
      await expect(page.getByRole('menuitem').filter({ hasText: 'Correct the readme' })).toContainText('Merged');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '#7 Merged' })).toBeVisible();

      // The agent can look, as nobody told it.
      await say(page, 'call: cortex_git pull_requests {}');
      // One that was refused would say so.
      await expect(page.getByRole('button', { name: 'Pull requests', exact: true })).toBeVisible();
      await expect(main(page).getByText('The command is done.')).toHaveCount(4);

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
