import { describe, expect, it } from 'vitest';

import { codexLoginCommand } from '~/helpers/harness.helper';

describe('harness.helper', () => {
  it('names the folder of Codex so that a shell takes it as it is', () => {
    expect(codexLoginCommand("/home/o'neil/my cortex")).toBe(
      "CODEX_HOME='/home/o'\\''neil/my cortex' pnpm --filter @cortex/codex-agent exec codex login"
    );
  });
});
