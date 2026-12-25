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

/** What each model is called on the screen. Its id is what the harness is told, and what a message, a thread and an agent keep. */
export const MODEL_NAME: Record<(typeof MODELS)[HarnessId][number], string> = {
  'claude-fable-5-2': 'Fable 5.2',
  'claude-fable-5-1': 'Fable 5.1',
  'claude-fable-5': 'Fable 5',
  'claude-opus-5-6': 'Opus 5.6',
  'claude-opus-5-5': 'Opus 5.5',
  'claude-opus-5': 'Opus 5',
  'claude-sonnet-5-6': 'Sonnet 5.6',
  'claude-sonnet-5-5': 'Sonnet 5.5',
  'claude-sonnet-5': 'Sonnet 5',
  'claude-haiku-5-5': 'Haiku 5.5',
  'claude-haiku-4-5': 'Haiku 4.5',
  'gpt-6.3-astra': 'GPT-6.3 Astra',
  'gpt-6.2-astra': 'GPT-6.2 Astra',
  'gpt-6-astra': 'GPT-6 Astra',
  'gpt-6.2-sol': 'GPT-6.2 Sol',
  'gpt-6.1-sol': 'GPT-6.1 Sol',
  'gpt-6-sol': 'GPT-6 Sol',
  'gpt-6.1-terra': 'GPT-6.1 Terra',
  'gpt-5.6-terra': 'GPT-5.6 Terra',
  'gpt-6-luna': 'GPT-6 Luna',
  'gpt-5.6-luna': 'GPT-5.6 Luna'
};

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

/** What each effort is called on the screen. */
export const EFFORT_NAME: Record<Effort, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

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
