import { AGENTS, expect, main, queued, say, startThread, test } from './utils/test.ts';

/** The model each agent starts on, and another of its harness. */
const MODELS = {
  Claude: { first: 'claude-opus-5-5', other: 'claude-fable-5-2' },
  Codex: { first: 'gpt-6.1-sol', other: 'gpt-6.2-sol' }
} as const;

const picker = (page: Parameters<typeof main>[0]) => page.getByRole('combobox', { name: 'Model' });

/** The line across the thread that says its model was switched. */
const switched = (page: Parameters<typeof main>[0], model: string) => main(page).getByText(`Switched to ${model}`);

const undo = (page: Parameters<typeof main>[0]) => main(page).getByRole('button', { name: 'Undo' });

async function pick(page: Parameters<typeof main>[0], model: string): Promise<void> {
  await picker(page).click();
  await page.getByRole('option', { name: model, exact: true }).click();
}

test.describe('models', () => {
  for (const agent of AGENTS) {
    const { first, other } = MODELS[agent];

    test(`has ${agent} go on with another model from the next message, still knowing the thread, and keeps it`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'which model');
      await expect(main(page)).toContainText(`Answer 1: ${first}`);

      await pick(page, other);
      await expect(switched(page, other)).toBeVisible();
      await expect(undo(page)).toBeVisible();
      await say(page, 'which model now');

      // Where it was switched stays in the thread, with nothing left to take back.
      await expect(main(page)).toContainText(new RegExp(`Answer 1: ${first}.*Switched to ${other}.*Answer 2: ${other}`, 's'));
      await expect(undo(page)).toHaveCount(0);
      // The footer of each turn names the model that wrote its reply.
      await expect(main(page)).toContainText(new RegExp(`Answer 1: ${first}.*${first} · .*Answer 2: ${other}.*${other} · `, 's'));
      await page.reload();
      await expect(picker(page)).toContainText(other);
      await expect(main(page)).toContainText(new RegExp(`Answer 1: ${first}.*Switched to ${other}.*Answer 2: ${other}`, 's'));
    });

    test(`leaves ${agent} on its model when the switch is taken back before the next message`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'which model');
      await expect(main(page)).toContainText(`Answer 1: ${first}`);
      await pick(page, other);

      await undo(page).click();
      await expect(switched(page, other)).toHaveCount(0);
      await expect(picker(page)).toContainText(first);
      await say(page, 'which model now');

      await expect(main(page)).toContainText(`Answer 2: ${first}`);
      await expect(main(page)).not.toContainText('Switched to');
    });

    test(`has ${agent} answer a message that waited on the model picked for it, once the turn before has ended`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'slowly');
      await expect(main(page)).toContainText('word2');

      await pick(page, other);
      await say(page, 'which model');
      await expect(queued(page)).toHaveText([/which model/]);

      await expect(main(page)).toContainText(`Answer 2: ${other}`);
    });
  }
});
