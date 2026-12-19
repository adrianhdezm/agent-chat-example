import type { Agent, Harnesses } from '@cortex/protocol';

import { HARNESS_NAME } from '~/helpers/harness.helper';

/** What an agent runs on, and with which model. */
export function describeAgent({ harness, model }: Pick<Agent, 'harness' | 'model'>): string {
  return `${HARNESS_NAME[harness]}, ${model ?? 'default model'}`;
}

/** Whether the server can run the agent: it has the credentials of its harness. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.some(({ id, isAvailable: isSetUp }) => id === harness && isSetUp) === true;
}
