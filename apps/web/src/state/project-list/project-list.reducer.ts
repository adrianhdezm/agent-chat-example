import type { Project } from '@cortex/protocol';

/** The projects as the sidebar shows them. */
export interface ProjectListState {
  /** Whether the server's projects are in: an empty list says nothing before. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** By name. */
  readonly projects: readonly Project[];
  /** The projects whose threads are folded away. Here and not in their rows, which a phone takes away each time its sidebar closes. */
  readonly foldedIds: readonly string[];
  /** Why they could not be loaded, when the status is `failed`. */
  readonly error: string | null;
}

export type ProjectListAction =
  | { readonly type: 'loaded'; readonly projects: readonly Project[] }
  | { readonly type: 'saved'; readonly project: Project }
  | { readonly type: 'deleted'; readonly projectId: string }
  | { readonly type: 'folded'; readonly projectId: string; readonly isFolded: boolean }
  | { readonly type: 'failed'; readonly error: string };

export const emptyProjectList: ProjectListState = { status: 'loading', projects: [], foldedIds: [], error: null };

/** Compares names as people do, which the server's database cannot: "Client 2" comes before "Client 10". */
const collator = new Intl.Collator(undefined, { numeric: true });

function byName(one: Project, other: Project): number {
  return collator.compare(one.name, other.name);
}

/** Once the projects are in, they stay as they are when they cannot be read again. */
export function projectListReducer(state: ProjectListState, action: ProjectListAction): ProjectListState {
  switch (action.type) {
    case 'loaded':
      return { ...state, status: 'ready', projects: action.projects.toSorted(byName), error: null };
    case 'saved': {
      const others = state.projects.filter(({ id }) => id !== action.project.id);
      return { ...state, projects: [...others, action.project].toSorted(byName) };
    }
    case 'deleted':
      return { ...state, projects: state.projects.filter(({ id }) => id !== action.projectId) };
    case 'folded': {
      const others = state.foldedIds.filter((id) => id !== action.projectId);
      return { ...state, foldedIds: action.isFolded ? [...others, action.projectId] : others };
    }
    case 'failed':
      return state.status === 'ready' ? state : { ...state, status: 'failed', error: action.error };
  }
}
