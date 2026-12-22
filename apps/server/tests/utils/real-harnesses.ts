import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';

import type { HarnessId } from '@cortex/protocol';

import { ClaudeHarnessService } from '../../src/harness/claude/claude-harness.service.ts';
import { CodexHarnessService } from '../../src/harness/codex/codex-harness.service.ts';
import type { Harness } from '../../src/harness/harness.ts';

const FAKE_CODEX = fileURLToPath(import.meta.resolve('@cortex/codex-agent/fake-codex'));

/**
 * A real harness, with a model that does not answer: each turn goes on until it is stopped. For Codex, a turn goes on only if its
 * message says `hang`, which every message of the tests that use these does.
 */
export interface RealHarness {
  readonly name: string;
  readonly id: HarnessId;
  setUp(folder: string): Promise<void>;
  tearDown(): Promise<void>;
  harness(folder: string): Harness;
}

/** The real Claude Agent SDK, against a model that takes the request and never answers. */
export function realClaude(): RealHarness {
  const model = createServer(() => undefined);
  return {
    name: 'Claude',
    id: 'claude',
    async setUp(folder) {
      await new Promise<void>((resolve) => model.listen(0, '127.0.0.1', resolve));
      const at = model.address();
      // Nothing of a Claude Code that runs the tests: it would take itself for a part of it.
      for (const name of Object.keys(process.env).filter((name) => name.startsWith('CLAUDE'))) {
        vi.stubEnv(name, undefined);
      }
      vi.stubEnv('ANTHROPIC_AUTH_TOKEN', undefined);
      vi.stubEnv('ANTHROPIC_API_KEY', 'not-a-key');
      vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${typeof at === 'object' && at ? String(at.port) : ''}`);
      vi.stubEnv('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', '1');
      // The harness sets it: this has it put back.
      vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(folder, 'home'));
    },
    async tearDown() {
      vi.unstubAllEnvs();
      model.closeAllConnections();
      await new Promise((resolve) => model.close(resolve));
    },
    harness: (folder) => new ClaudeHarnessService(path.join(folder, 'home'), { privatePaths: [] })
  };
}

/** `@cortex/codex-agent` and its fake `codex app-server`. */
export function realCodex(): RealHarness {
  return {
    name: 'Codex',
    id: 'codex',
    setUp: () => Promise.resolve(),
    tearDown: () => Promise.resolve(),
    harness: (folder) => new CodexHarnessService(path.join(folder, 'codex-home'), { codexPath: FAKE_CODEX })
  };
}
