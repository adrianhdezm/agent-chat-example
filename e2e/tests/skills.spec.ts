import { AGENTS, expect, main, say, test, unique } from './utils/test.ts';

type Page = Parameters<typeof main>[0];

/** Makes a skill on the Skills page. */
async function makeSkill(page: Page, name: string, instructions: string): Promise<void> {
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'New skill' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('textbox', { name: 'Description' }).fill('Writes release notes. Use it when a release is cut.');
  await page.getByRole('textbox', { name: 'Instructions' }).fill(instructions);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Makes an agent on a harness, with a skill, on the Agents page. */
async function makeAgent(page: Page, name: string, harness: (typeof AGENTS)[number], skill: string): Promise<void> {
  await page.goto('/#/agents');
  await page.getByRole('button', { name: 'New agent' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('combobox', { name: 'Runs on' }).click();
  await page.getByRole('option', { name: harness }).click();
  await page.getByRole('checkbox', { name: skill, exact: true }).check();
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function startThreadWith(page: Page, agent: string): Promise<void> {
  await page.getByLabel('New Thread', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Agent' }).click();
  await page.getByRole('option', { name: agent, exact: true }).click();
}

test.describe('skills', () => {
  for (const harness of AGENTS) {
    test(`tells an agent on ${harness} of its skill, which its commands can read where it is`, async ({ page, app }) => {
      const skill = unique('notes');
      const agent = unique('Skilled');
      await makeSkill(page, skill, 'Group the notes by what changed.');
      await makeAgent(page, agent, harness, skill);

      // The model is told of the skill, by its name.
      await startThreadWith(page, agent);
      await say(page, 'which skills');
      await expect(main(page)).toContainText(`Answer 1: ${skill}`);

      // The skill is a file beside the thread's folder. Whether a command can write it is not tried here: this app keeps all it has
      // in the temporary folder, where both sandboxes let commands write.
      await say(page, `run: cat ../.skills/$(basename "$PWD")/cortex/skills/${skill}/SKILL.md > read.txt`);
      await expect(main(page)).toContainText('The command is done.');
      expect(app.readFromThread('read.txt')).toContain(`name: ${skill}`);
      expect(app.readFromThread('read.txt')).toContain('Group the notes by what changed.');
    });

    test(`has an agent on ${harness} take up the skill a message calls with a slash, picked from the menu or typed`, async ({ page }) => {
      const skill = unique('notes');
      const agent = unique('Skilled');
      await makeSkill(page, skill, 'Group the notes by what changed.');
      await makeAgent(page, agent, harness, skill);
      await startThreadWith(page, agent);
      const box = page.getByRole('textbox', { name: 'Message' });

      // Picked from the menu, which the start of its name opens: the first message of the thread.
      await box.pressSequentially(`/${skill.slice(0, 7)}`);
      await expect(page.getByRole('listbox', { name: 'Skills' }).getByRole('option', { name: `/${skill}` })).toBeVisible();
      await box.press('Enter');
      await expect(box).toHaveValue(`/${skill} `);
      await box.pressSequentially('which call');
      await box.press('Enter');

      // The message is kept as it was typed, and the model was given what the skill says.
      await expect(main(page)).toContainText(`/${skill} which call`);
      await expect(main(page)).toContainText(new RegExp(`Answer 1: ${skill}`));

      // Typed in the middle of a message, in the same session. Its answer is the second or the third: Claude's SDK gives its model
      // such a message twice, as it was typed and as the command it ran for the skill.
      await say(page, `Now with /${skill} again: which call now`);
      await expect(main(page)).toContainText(new RegExp(`Answer [23]: ${skill}`));

      // A slash and a name that is no skill of the agent calls nothing.
      await page.getByLabel('New Thread', { exact: true }).click();
      await page.getByRole('combobox', { name: 'Agent' }).click();
      await page.getByRole('option', { name: agent, exact: true }).click();
      await say(page, '/deploy which call');
      await expect(main(page)).toContainText('Answer 1: none');
    });

    test(`tells an agent on ${harness} of no skill when it has none`, async ({ page }) => {
      await page.goto('/');
      await startThreadWith(page, harness);
      await say(page, 'which skills');

      await expect(main(page)).toContainText('Answer 1: none');
    });
  }

  test('leaves a thread the skill it began with when the skill is deleted, and a new thread has it no more', async ({ page }) => {
    const skill = unique('notes');
    const agent = unique('Skilled');
    await makeSkill(page, skill, 'Group the notes by what changed.');
    await makeAgent(page, agent, 'Claude', skill);
    await startThreadWith(page, agent);
    await say(page, 'which skills');
    await expect(main(page)).toContainText(`Answer 1: ${skill}`);
    const thread = page.url();

    // Deleted on its own page, once that is confirmed.
    await page.goto('/#/skills');
    await page.getByRole('link', { name: skill, exact: true }).click();
    await page.getByRole('button', { name: 'Delete skill' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible();

    // Another model starts another session of the thread, which reads its skills again.
    await page.goto(thread);
    await page.getByRole('combobox', { name: 'Model' }).click();
    await page.getByRole('option', { name: 'claude-fable-5-2', exact: true }).click();
    await say(page, 'which skills now');
    await expect(main(page)).toContainText(`Answer 2: ${skill}`);

    await startThreadWith(page, agent);
    await say(page, 'which skills');
    await expect(main(page)).toContainText('Answer 1: none');
  });
});
