import { type HarnessId, MODELS, type ModelId, isModelOf } from '@cortex/protocol';

/** A setting from `.env`; an empty value, as `.env.example` leaves the keys, is none. */
export function setEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

/** A setting the server cannot start without. */
export function requireEnv(name: string): string {
  const value = setEnv(name);
  if (value === undefined) {
    throw new Error(`${name} is not set: copy .env.example to .env and fill it in`);
  }
  return value;
}

/** A setting that names a model of the harness, if it is set. The server does not start with another. */
export function modelEnv<Harness extends HarnessId>(name: string, harness: Harness): ModelId<Harness> | undefined {
  const model = setEnv(name);
  if (model !== undefined && !isModelOf(harness, model)) {
    throw new Error(`${name} is ${model}, which is not one of ${MODELS[harness].join(', ')}`);
  }
  return model;
}
