import { type Agent, HARNESS_NAME, type HarnessId, type Harnesses, type ModelId, effortOn } from '@cortex/protocol';

import { type Run, formatRunChange } from '~/helpers/run.helper';

/** The model an agent on the harness runs on when it names none; none before the server said. */
export function defaultModelOf(harness: HarnessId, harnesses: Harnesses | null): ModelId | undefined {
  return harnesses?.harnesses.find(({ id }) => id === harness)?.defaultModel;
}

/** What the first turn of a thread with the agent runs with: its own model and effort, or else those of its harness and of that model. */
export function runOfAgent(
  { harness, model, effort }: Pick<Agent, 'harness' | 'model' | 'effort'>,
  harnesses: Harnesses | null
): Run | undefined {
  const runsOn = model ?? defaultModelOf(harness, harnesses);
  return runsOn && { model: runsOn, effort: effortOn(runsOn, effort) };
}

/** What an agent runs on, with which model and with what effort, by name. */
export function describeAgent(agent: Pick<Agent, 'harness' | 'model' | 'effort'>, harnesses: Harnesses | null): string {
  const run = runOfAgent(agent, harnesses);
  const name = HARNESS_NAME[agent.harness];
  return run === undefined
    ? name
    : `${name}, ${formatRunChange({ model: run.model, ...(run.effort === null ? {} : { effort: run.effort }) })}`;
}

/** Whether the server can run the agent: it has the credentials of its harness. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.some(({ id, isAvailable: isSetUp }) => id === harness && isSetUp) === true;
}
