import { AGENTS, expect, main, say, startThread, test } from './utils/test.ts';

/** The model each agent starts on. */
const MODEL = { Claude: 'claude-opus-5-5', Codex: 'gpt-6.1-sol' } as const;

test.describe('slash', () => {
  for (const agent of AGENTS) {
    // Claude's SDK has commands of its own by these names. It would answer the first two itself, with no word to the model, and
    // forget what was said for the first; for the third it would change the model the session runs on.
    test(`has ${agent} read a message that starts with a slash as any other, and go on as it was`, async ({ page }) => {
      await startThread(page, agent);
      await say(page, 'hello');
      await expect(main(page)).toContainText('Answer 1: hello');

      await say(page, '/clear');
      await expect(main(page)).toContainText('Answer 2: /clear');
      await say(page, '/compact');
      await expect(main(page)).toContainText('Answer 3: /compact');

      // It still runs on its model, and still knows the three messages before.
      await say(page, '/model claude-haiku-4-5 and which model');
      await expect(main(page)).toContainText(`Answer 4: ${MODEL[agent]}`);
      await say(page, '/etc/hosts is a file');
      await expect(main(page)).toContainText('Answer 5: /etc/hosts is a file');
    });
  }
});
