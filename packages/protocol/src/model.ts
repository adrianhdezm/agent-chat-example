import { z } from 'zod';

import type { HarnessId } from './harness.ts';

/**
 * The models there are, by what runs them: no agent runs on another, also not by default. Of each family its maker offers, they are the
 * three latest versions, or fewer when there are no more. A family's versions are together, the latest first.
 */
export const MODELS = {
  claude: [
    'claude-fable-5-2',
    'claude-fable-5-1',
    'claude-fable-5',
    'claude-opus-5-6',
    'claude-opus-5-5',
    'claude-opus-5',
    'claude-sonnet-5-6',
    'claude-sonnet-5-5',
    'claude-sonnet-5',
    'claude-haiku-5-5',
    'claude-haiku-4-5'
  ],
  codex: [
    'gpt-6.3-astra',
    'gpt-6.2-astra',
    'gpt-6-astra',
    'gpt-6.2-sol',
    'gpt-6.1-sol',
    'gpt-6-sol',
    'gpt-6.1-terra',
    'gpt-5.6-terra',
    'gpt-6-luna',
    'gpt-5.6-luna'
  ]
} as const satisfies Record<HarnessId, readonly string[]>;

/** A model of any harness; `isModelOf` says whether it is one of a given harness. */
export const modelIdSchema = z.enum([...MODELS.claude, ...MODELS.codex]);
export type ModelId<Harness extends HarnessId = HarnessId> = (typeof MODELS)[Harness][number];

/** Whether the harness has the model. */
export function isModelOf<Harness extends HarnessId>(harness: Harness, model: string): model is ModelId<Harness> {
  const models: readonly string[] = MODELS[harness];
  return models.includes(model);
}
