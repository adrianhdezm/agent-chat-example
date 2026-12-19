import { useReducer } from 'react';

import { splitRepositoryName } from '@cortex/protocol';

import { HttpError } from '~/lib/http-error';
import { type RepositoryCheckState, emptyCheck, problemOf, readAddress, repositoryCheckReducer } from '~/lib/repository-check';
import { fetchGitHubRepository, fetchGitHubStatus } from '~/services/github.service';

interface RepositoryCheck extends RepositoryCheckState {
  readonly edit: (address: string) => void;
  /** Looks up what the address stands for, and adds it when there is such a repository. */
  readonly add: () => Promise<void>;
}

/** The adding of a repository to those there are, by its name or address. `onFound` gets its full name. */
export function useRepositoryCheck(names: readonly string[], onFound: (fullName: string) => void): RepositoryCheck {
  const [state, dispatch] = useReducer(repositoryCheckReducer, emptyCheck);

  const add = async (): Promise<void> => {
    const read = readAddress(state.address, names);
    if ('error' in read) {
      dispatch({ type: 'refused', error: read.error });
      return;
    }
    dispatch({ type: 'checking' });
    try {
      const { host } = splitRepositoryName(read.fullName);
      const status = await fetchGitHubStatus(host);
      const problem = problemOf(status, host);
      if (problem !== undefined) {
        dispatch({ type: 'refused', error: problem });
        return;
      }
      const repository = await fetchGitHubRepository(read.fullName);
      dispatch({ type: 'found', repository });
      onFound(repository.fullName);
    } catch (err) {
      console.error('Could not look up the repository', err);
      dispatch({
        type: 'refused',
        error: err instanceof HttpError && err.status < 500 ? err.message : 'Could not look up the repository.'
      });
    }
  };

  return {
    ...state,
    edit: (address) => {
      dispatch({ type: 'edited', address });
    },
    add
  };
}
