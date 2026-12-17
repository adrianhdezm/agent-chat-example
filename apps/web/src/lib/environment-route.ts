import { generatePath } from 'react-router';

/** Where the environments are, in the URL's hash. */
export const ENVIRONMENTS_PATH = '/environments';
export const ENVIRONMENT_PATH = '/environments/:environmentId';

export function pathOfEnvironment(environmentId: string): string {
  return generatePath(ENVIRONMENT_PATH, { environmentId });
}
