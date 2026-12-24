import { AGENTS, expect, main, say, test, unique } from './utils/test.ts';

type Page = Parameters<typeof main>[0];

/** A model of each harness that its agents do not start on. */
const OTHER_MODEL = { Claude: 'claude-fable-5-2', Codex: 'gpt-6.2-sol' } as const;

/** Makes a skill on the Skills page, which anyone can start unless it says who. */
async function makeSkill(page: Page, name: string, instructions: string, startedBy?: 'Only you' | 'Only the agent'): Promise<void> {
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'New skill' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  if (startedBy !== undefined) {
    await page.getByRole('radio', { name: startedBy }).check();
  }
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
      // Into a file named for the skill: the tests of a worker share an app, which finds a thread's file by its name.
      const copy = `${skill}.txt`;
      await say(page, `run: cat ../.skills/$(basename "$PWD")/cortex/skills/${skill}/SKILL.md > ${copy}`);
      await expect(main(page)).toContainText('The command is done.');
      expect(app.readFromThread(copy)).toContain(`name: ${skill}`);
      expect(app.readFromThread(copy)).toContain('Group the notes by what changed.');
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

      // A colon right after the name is no part of it.
      await startThreadWith(page, agent);
      await say(page, `/${skill}: which call`);
      await expect(main(page)).toContainText(`Answer 1: ${skill}`);
    });

    test(`tells an agent on ${harness} of a skill no message can call, which a slash and its name do not call`, async ({ page }) => {
      const [callable, agentOnly] = [unique('notes'), unique('style')];
      const agent = unique('Skilled');
      await makeSkill(page, callable, 'Group the notes by what changed.');
      await makeSkill(page, agentOnly, 'Write short sentences.', 'Only the agent');
      await makeAgent(page, agent, harness, callable);
      await page.goto('/#/agents');
      await page.getByRole('link', { name: agent, exact: true }).click();
      await page.getByRole('checkbox', { name: agentOnly, exact: true }).check();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await startThreadWith(page, agent);
      const box = page.getByRole('textbox', { name: 'Message' });

      // The box offers the one that can be called, and not the other.
      await box.pressSequentially('/');
      await expect(page.getByRole('listbox', { name: 'Skills' }).getByRole('option')).toHaveText([new RegExp(`^/${callable}`)]);
      await box.fill('');

      // Its name after a slash, at the very start, reaches the model as it was typed: it is told of both skills, and given none to follow.
      await say(page, `/${agentOnly} which call`);
      await expect(main(page)).toContainText('Answer 1: none');
      await say(page, 'which skills');
      await expect(main(page)).toContainText(new RegExp(`Answer 2: (${callable} ${agentOnly}|${agentOnly} ${callable})`));
    });

    test(`keeps a skill only the user can start from an agent on ${harness}, until a message calls it`, async ({ page }) => {
      const skill = unique('deploy');
      const agent = unique('Skilled');
      await makeSkill(page, skill, 'Put it live.', 'Only you');
      await makeAgent(page, agent, harness, skill);
      await startThreadWith(page, agent);
      const box = page.getByRole('textbox', { name: 'Message' });

      await say(page, 'which skills');
      await expect(main(page)).toContainText('Answer 1: none');

      // The box offers it, and a message that calls it has the model given what it says.
      await box.pressSequentially('/');
      await expect(page.getByRole('listbox', { name: 'Skills' }).getByRole('option')).toHaveText([new RegExp(`^/${skill}`)]);
      await box.fill('');
      await say(page, `/${skill} which call`);
      await expect(main(page)).toContainText(new RegExp(`Answer [23]: ${skill}`));
    });

    test(`tells an agent on ${harness} of no skill when it has none`, async ({ page }) => {
      await page.goto('/');
      await startThreadWith(page, harness);
      await say(page, 'which skills');

      await expect(main(page)).toContainText('Answer 1: none');
    });
  }

  for (const harness of AGENTS) {
    test(`has a thread on ${harness} take its agent's skills again when it is switched to another model, and not before`, async ({
      page
    }) => {
      // Arrange
      const [first, second] = [unique('notes'), unique('docs')];
      const agent = unique('Skilled');
      await makeSkill(page, first, 'Group the notes by what changed.');
      await makeSkill(page, second, 'Write the docs.');
      await makeAgent(page, agent, harness, first);
      await startThreadWith(page, agent);
      await say(page, 'which skills');
      await expect(main(page)).toContainText(`Answer 1: ${first}`);
      const thread = page.url();
      const box = page.getByRole('textbox', { name: 'Message' });
      const offered = page.getByRole('listbox', { name: 'Skills' }).getByRole('option');

      // Act: the agent gets the second skill in place of the first, on its page.
      await page.goto('/#/agents');
      await page.getByRole('link', { name: agent, exact: true }).click();
      await page.getByRole('checkbox', { name: first, exact: true }).uncheck();
      await page.getByRole('checkbox', { name: second, exact: true }).check();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await page.goto(thread);

      // Assert: the thread goes on with the skill it began with, and the box offers that one.
      await say(page, 'which skills now');
      await expect(main(page)).toContainText(`Answer 2: ${first}`);
      await box.pressSequentially('/');
      await expect(offered).toHaveText([new RegExp(`^/${first}`)]);
      await box.fill('');

      // With another model picked, the box offers what the agent has by now, and the model is told of it with the next message.
      await page.getByRole('combobox', { name: 'Model' }).click();
      await page.getByRole('option', { name: OTHER_MODEL[harness], exact: true }).click();
      await box.pressSequentially('/');
      await expect(offered).toHaveText([new RegExp(`^/${second}`)]);
      await box.fill('');
      await say(page, 'which skills then');
      await expect(main(page)).toContainText(`Answer 3: ${second}`);
      await expect(main(page)).not.toContainText(`Answer 3: ${first}`);
    });
  }

  for (const harness of AGENTS) {
    test(`has a thread on ${harness} take its agent's skills again when it is asked to, and go on with what was said`, async ({
      page,
      app
    }) => {
      // Arrange
      const [first, second] = [unique('notes'), unique('docs')];
      const agent = unique('Skilled');
      await makeSkill(page, first, 'Group the notes by what changed.');
      await makeSkill(page, second, 'Write the docs.');
      await makeAgent(page, agent, harness, first);
      await startThreadWith(page, agent);
      await say(page, 'which skills');
      await expect(main(page)).toContainText(`Answer 1: ${first}`);
      const thread = page.url();
      const update = page.getByRole('button', { name: 'Update skills' });
      await expect(update).toHaveCount(0);

      // Act: the first skill says something else, and the agent gets the second too.
      await page.goto('/#/skills');
      await page.getByRole('link', { name: first, exact: true }).click();
      await page.getByRole('textbox', { name: 'Instructions' }).fill('Keep the notes short.');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await page.goto('/#/agents');
      await page.getByRole('link', { name: agent, exact: true }).click();
      await page.getByRole('checkbox', { name: second, exact: true }).check();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await page.goto(thread);
      await expect(main(page)).toContainText(`${second} added, ${first} updated`);
      await update.click();
      await expect(update).toHaveCount(0);

      // Assert: the model is told, and knows what was said; the files say what the skill says now, and a message calls the other.
      // Codex is told of all of its skills again, and Claude of the new one alone, as the description of the other is the same.
      await say(page, 'which skills now');
      const told = harness === 'Claude' ? second : `(${first} ${second}|${second} ${first})`;
      await expect(main(page)).toContainText(new RegExp(`Answer 2: ${told}`));
      const copy = `${first}.txt`;
      await say(page, `run: cat ../.skills/$(basename "$PWD")/cortex/skills/${first}/SKILL.md > ${copy}`);
      await expect(main(page)).toContainText('The command is done.');
      expect(app.readFromThread(copy)).toContain('Keep the notes short.');
      await say(page, `/${second} which call`);
      await expect(main(page)).toContainText(new RegExp(`Answer \\d: ${second}`));
    });
  }

  for (const harness of AGENTS) {
    test(`leaves a thread on ${harness} a skill that is deleted until it is switched to another model, and a new thread has it no more`, async ({
      page
    }) => {
      // Arrange
      const skill = unique('notes');
      const agent = unique('Skilled');
      await makeSkill(page, skill, 'Group the notes by what changed.');
      await makeAgent(page, agent, harness, skill);
      await startThreadWith(page, agent);
      await say(page, `/${skill} which call`);
      await expect(main(page)).toContainText(`Answer 1: ${skill}`);
      const thread = page.url();
      const box = page.getByRole('textbox', { name: 'Message' });
      const menu = page.getByRole('listbox', { name: 'Skills' });

      // Act: deleted on its own page, once that is confirmed.
      await page.goto('/#/skills');
      await page.getByRole('link', { name: skill, exact: true }).click();
      await page.getByRole('button', { name: 'Delete skill' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible();
      await page.goto(thread);

      // Assert: the thread still has what the skill said, and a message can call it.
      await box.pressSequentially('/');
      await expect(menu.getByRole('option')).toHaveText([new RegExp(`^/${skill}`)]);
      await box.fill('');
      await say(page, `/${skill} which call now`);
      await expect(main(page)).toContainText(new RegExp(`Answer [23]: ${skill}`));

      // With another model the thread takes what its agent has by now, which is the skill no more: the box offers none, and a
      // message that names it calls nothing.
      await page.getByRole('combobox', { name: 'Model' }).click();
      await page.getByRole('option', { name: OTHER_MODEL[harness], exact: true }).click();
      await box.pressSequentially('/');
      await expect(menu).toHaveCount(0);
      await box.fill('');
      await say(page, `Use /${skill} then: which call`);
      await expect(main(page)).toContainText(/Answer \d: none/);

      // Nor has a thread that begins now.
      await startThreadWith(page, agent);
      await say(page, 'which skills');
      await expect(main(page)).toContainText('Answer 1: none');
    });
  }
});
