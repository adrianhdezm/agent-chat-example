import { type Context, createContext, use } from 'react';

/**
 * A context for one part of a slice of state, and the hook that reads it. Each slice has one for what it holds and one for its
 * actions, so that what only acts is not rendered again when the state changes.
 */
export function createStateContext<T>(hookName: string, providerName: string): readonly [Context<T | null>, () => T] {
  const StateContext = createContext<T | null>(null);
  const useStateContext = (): T => {
    const value = use(StateContext);
    if (value === null) {
      throw new Error(`${hookName} needs a ${providerName} above it`);
    }
    return value;
  };
  return [StateContext, useStateContext];
}
