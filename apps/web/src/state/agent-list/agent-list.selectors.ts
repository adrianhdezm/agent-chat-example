import {
  type Agent,
  HARNESS_NAME,
  type HarnessId,
  type HarnessStatus,
  type Harnesses,
  type ModelId,
  effortOn,
  needsSetup
} from '@cortex/protocol';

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

/** How the login of a harness stands; none before the server said. */
export function statusOf(harness: HarnessId, harnesses: Harnesses | null): HarnessStatus | undefined {
  return harnesses?.harnesses.find(({ id }) => id === harness)?.status;
}

/** Whether a thread can be put with the agent: the login of its harness works, or could not be checked and may. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  const status = statusOf(harness, harnesses);
  return status === 'ready' || status === 'unverified';
}

/** Whether nothing can run on the harness until it is logged in, as far as the server said. */
export function lacksSetup(harness: HarnessId, harnesses: Harnesses | null): boolean {
  const status = statusOf(harness, harnesses);
  return status !== undefined && needsSetup(status);
}

/** The agents to show: a built-in one is its harness, and is there only once that is set up. One someone made stays, as it is theirs. */
export function shownAgents(agents: readonly Agent[], harnesses: Harnesses | null): readonly Agent[] {
  return agents.filter(({ harness, isBuiltIn }) => !isBuiltIn || !lacksSetup(harness, harnesses));
}

/** Whether there is nothing a thread could run on. */
export function isNothingSetUp(harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.every(({ status }) => needsSetup(status)) === true;
}
