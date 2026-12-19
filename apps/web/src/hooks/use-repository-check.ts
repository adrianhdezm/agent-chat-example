import { useReducer } from 'react';

import { type GitHubRepository, splitRepositoryName } from '@cortex/protocol';

import { problemOf, readAddress } from '~/helpers/repository.helper';
import { HttpError } from '~/lib/http-error';
import { fetchGitHubRepository, fetchGitHubStatus } from '~/services/github.service';

/** The adding of a repository to an environment, which is looked up first. */
interface RepositoryCheckState {
  readonly address: string;
  readonly isChecking: boolean;
  readonly error: string | null;
  /** What is good to know of one that was just added. */
  readonly note: string | null;
}

type RepositoryCheckAction =
  | { readonly type: 'edited'; readonly address: string }
  | { readonly type: 'checking' }
  | { readonly type: 'found'; readonly repository: GitHubRepository }
  | { readonly type: 'refused'; readonly error: string };

const emptyCheck: RepositoryCheckState = { address: '', isChecking: false, error: null, note: null };

function repositoryCheckReducer(state: RepositoryCheckState, action: RepositoryCheckAction): RepositoryCheckState {
  switch (action.type) {
    case 'edited':
      return { ...state, address: action.address, error: null, note: null };
    case 'checking':
      return { ...state, isChecking: true, error: null, note: null };
    case 'found': {
      const { fullName, canPush } = action.repository;
      return {
        ...emptyCheck,
        note: canPush ? null : `You can read ${fullName}, and not push to it: agents cannot open pull requests from it.`
      };
    }
    case 'refused':
      return { ...state, isChecking: false, error: action.error };
  }
}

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
