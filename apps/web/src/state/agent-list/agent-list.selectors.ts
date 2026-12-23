import { type Agent, HARNESS_NAME, type HarnessId, type Harnesses, type ModelId } from '@cortex/protocol';

/** The model an agent on the harness runs on when it names none; none before the server said. */
export function defaultModelOf(harness: HarnessId, harnesses: Harnesses | null): ModelId | undefined {
  return harnesses?.harnesses.find(({ id }) => id === harness)?.defaultModel;
}

/** What an agent runs on, and with which model: its own, or else the one of its harness, by its name. */
export function describeAgent({ harness, model }: Pick<Agent, 'harness' | 'model'>, harnesses: Harnesses | null): string {
  const runsOn = model ?? defaultModelOf(harness, harnesses);
  return runsOn === undefined ? HARNESS_NAME[harness] : `${HARNESS_NAME[harness]}, ${runsOn}`;
}

/** Whether the server can run the agent: it has the credentials of its harness. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.some(({ id, isAvailable: isSetUp }) => id === harness && isSetUp) === true;
}
