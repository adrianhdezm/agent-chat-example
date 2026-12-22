/**
 * The `types` of an XState machine's `setup`: XState reads only the type of this value, never the value, so it is the one place an
 * assertion stands in for a value.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters, @typescript-eslint/consistent-type-assertions -- XState is typed through this value's type alone.
export const machineTypes = <T>(): T => ({}) as T;
