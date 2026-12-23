import { type Agent, HARNESS_NAME, type HarnessId, type Harnesses, type ModelId, effortOn } from '@cortex/protocol';

/** The model an agent on the harness runs on when it names none; none before the server said. */
export function defaultModelOf(harness: HarnessId, harnesses: Harnesses | null): ModelId | undefined {
  return harnesses?.harnesses.find(({ id }) => id === harness)?.defaultModel;
}

/** What an agent runs on, with which model and with what effort: its own, or else those of its harness and of its model, by name. */
export function describeAgent(
  { harness, model, effort }: Pick<Agent, 'harness' | 'model' | 'effort'>,
  harnesses: Harnesses | null
): string {
  const runsOn = model ?? defaultModelOf(harness, harnesses);
  const worksWith = runsOn === undefined ? null : effortOn(runsOn, effort);
  return [HARNESS_NAME[harness], runsOn, worksWith === null ? undefined : `${worksWith} effort`]
    .filter((part) => part !== undefined)
    .join(', ');
}

/** Whether the server can run the agent: it has the credentials of its harness. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.some(({ id, isAvailable: isSetUp }) => id === harness && isSetUp) === true;
}
