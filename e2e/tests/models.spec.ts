import { AGENTS, expect, main, pickModel, runPicker as picker, queued, say, startThread, test } from './utils/test.ts';

/** The model each agent starts on, another of its harness, and the effort its first model works with unless asked for another: as the model is told, and by name. */
const MODELS = {
  Claude: {
    first: { id: 'claude-opus-5-5', name: 'Opus 5.5' },
    other: { id: 'claude-fable-5-2', name: 'Fable 5.2' },
    effort: { id: 'medium', name: 'Medium' }
  },
  Codex: {
    first: { id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol' },
    other: { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    effort: { id: 'low', name: 'Low' }
  }
} as const;

/** The line across the thread that says its model was switched. */
const switched = (page: Parameters<typeof main>[0], model: string) => main(page).getByText(`Switched to ${model}`);

const undo = (page: Parameters<typeof main>[0]) => main(page).getByRole('button', { name: 'Undo' });

test.describe('models', () => {
  for (const agent of AGENTS) {
    const { first, other, effort } = MODELS[agent];

    test(`has ${agent} go on with another model from the next message, still knowing the thread, and keeps it`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'which model');
      await expect(main(page)).toContainText(`Answer 1: ${first.id}`);

      await pickModel(page, other.name);
      await expect(switched(page, other.name)).toBeVisible();
      await expect(undo(page)).toBeVisible();
      await say(page, 'which model now');

      // Where it was switched stays in the thread, with nothing left to take back.
      await expect(main(page)).toContainText(new RegExp(`Answer 1: ${first.id}.*Switched to ${other.name}.*Answer 2: ${other.id}`, 's'));
      await expect(undo(page)).toHaveCount(0);
      // The footer of each turn names the model that wrote its reply.
      await expect(main(page)).toContainText(
        new RegExp(`Answer 1: ${first.id}.*${first.name} · .*Answer 2: ${other.id}.*${other.name} · `, 's')
      );
      await page.reload();
      await expect(picker(page)).toContainText(other.name);
      await expect(main(page)).toContainText(new RegExp(`Answer 1: ${first.id}.*Switched to ${other.name}.*Answer 2: ${other.id}`, 's'));
    });

    test(`leaves ${agent} on its model when the switch is taken back before the next message`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'which model');
      await expect(main(page)).toContainText(`Answer 1: ${first.id}`);
      await pickModel(page, other.name);

      await undo(page).click();
      await expect(switched(page, other.name)).toHaveCount(0);
      await expect(picker(page)).toContainText(first.name);
      await say(page, 'which model now');

      await expect(main(page)).toContainText(`Answer 2: ${first.id}`);
      await expect(main(page)).not.toContainText('Switched to');
    });

    test(`has ${agent}'s model work with another effort from the next message, says so in the thread, and keeps it`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'which effort');
      await expect(main(page)).toContainText(`Answer 1: ${effort.id}`);

      await picker(page).click();
      await page.getByRole('menuitemradio', { name: 'Max', exact: true }).click();
      await page.keyboard.press('Escape');
      await expect(main(page).getByText('Switched to max effort')).toBeVisible();
      await expect(undo(page)).toBeVisible();
      await say(page, 'which effort now');

      // The model was asked for it, the thread says where, and the footer of each turn names the effort its model worked with.
      const thread = new RegExp(
        `Answer 1: ${effort.id}.*${first.name} · ${effort.name} · .*Switched to max effort.*Answer 2: max.*${first.name} · Max · `,
        's'
      );
      await expect(main(page)).toContainText(thread);
      await page.reload();
      await expect(picker(page)).toContainText('Max');
      await expect(main(page)).toContainText(thread);
    });

    test(`has ${agent} answer a message that waited on the model picked for it, once the turn before has ended`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'slowly');
      await expect(main(page)).toContainText('word2');

      await pickModel(page, other.name);
      await say(page, 'which model');
      await expect(queued(page)).toHaveText([/which model/]);

      await expect(main(page)).toContainText(`Answer 2: ${other.id}`);
    });
  }
});
