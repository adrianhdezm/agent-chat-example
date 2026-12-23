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

/**
 * How hard a model is told to think, from least to most. A harness can have more of its own, as Codex's `ultra`: those are other ways
 * to work, and not offered.
 */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export const effortSchema = z.enum(EFFORTS);
export type Effort = z.infer<typeof effortSchema>;

/**
 * The effort each model works with when it is asked for none, as its harness has it; null for a model that takes none. Kept with
 * `MODELS`, and read from the installed SDK as a model goes in there: `codex debug models --bundled` says Codex's, and Claude's is
 * what the Agent SDK sends for the model when it is given no effort.
 */
export const MODEL_EFFORT: Record<ModelId, Effort | null> = {
  'claude-fable-5-2': 'medium',
  'claude-fable-5-1': 'high',
  'claude-fable-5': 'high',
  'claude-opus-5-6': 'medium',
  'claude-opus-5-5': 'medium',
  'claude-opus-5': 'high',
  'claude-sonnet-5-6': 'medium',
  'claude-sonnet-5-5': 'medium',
  'claude-sonnet-5': 'high',
  'claude-haiku-5-5': 'medium',
  'claude-haiku-4-5': null,
  'gpt-6.3-astra': 'low',
  'gpt-6.2-astra': 'low',
  'gpt-6-astra': 'low',
  'gpt-6.2-sol': 'low',
  'gpt-6.1-sol': 'low',
  'gpt-6-sol': 'medium',
  'gpt-6.1-terra': 'low',
  'gpt-5.6-terra': 'medium',
  'gpt-6-luna': 'medium',
  'gpt-5.6-luna': 'medium'
};

/** The effort a model works with: the one asked for, or its own when none is. None for a model that takes none, whatever is asked. */
export function effortOn(model: ModelId, asked: Effort | null): Effort | null {
  const own = MODEL_EFFORT[model];
  return own === null ? null : (asked ?? own);
}
