import { AGENTS, expect, main, queued, say, startThread, test } from './utils/test.ts';

/** The model each agent starts on, and another of its harness. */
const MODELS = {
  Claude: { first: 'claude-opus-5-5', other: 'claude-fable-5-2' },
  Codex: { first: 'gpt-6.1-sol', other: 'gpt-6.2-sol' }
} as const;

const picker = (page: Parameters<typeof main>[0]) => page.getByRole('combobox', { name: 'Model' });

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
      await say(page, 'which model now');

      await expect(main(page)).toContainText(`Answer 2: ${other}`);
      await page.reload();
      await expect(picker(page)).toContainText(other);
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
