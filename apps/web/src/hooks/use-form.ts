import { useReducer } from 'react';

/** What was changed in a form, apart from what is saved, which can be changed elsewhere in the meantime. */
export interface FormState<Fields> {
  readonly changes: Partial<Fields>;
  /** `saved` until something is changed again. */
  readonly status: 'editing' | 'saving' | 'saved';
  readonly error: string | null;
}

export type FormAction<Fields> =
  | { readonly type: 'edited'; readonly changes: Partial<Fields> }
  | { readonly type: 'discarded' }
  | { readonly type: 'submitted' }
  | { readonly type: 'saved'; readonly changes: Partial<Fields> }
  | { readonly type: 'refused'; readonly error: string };

export const untouchedForm = { changes: {}, status: 'editing', error: null } as const;

/** Compared by what is in them: a list is a new one with each edit. */
function isSame(one: unknown, other: unknown): boolean {
  return one === other || JSON.stringify(one) === JSON.stringify(other);
}

/** The changes that are not in the saved ones: what was typed while they were being saved. */
function changesSince<Fields extends object>(changes: Partial<Fields>, saved: Partial<Fields>): Partial<Fields> {
  const left = { ...changes };
  for (const field in changes) {
    if (isSame(changes[field], saved[field])) {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- a copy made here, whose type lets any field be left out
      delete left[field];
    }
  }
  return left;
}

/** Whether saving the changes would change anything. */
export function hasChanges<Fields extends object>(saved: Partial<Fields>, changes: Partial<Fields>): boolean {
  return Object.keys(changesSince(changes, saved)).length > 0;
}

export function formReducer<Fields extends object>(state: FormState<Fields>, action: FormAction<Fields>): FormState<Fields> {
  switch (action.type) {
    case 'edited':
      // What was wrong may be right by now; saving says so if it is not.
      return { changes: { ...state.changes, ...action.changes }, status: state.status === 'saving' ? 'saving' : 'editing', error: null };
    case 'discarded':
      return untouchedForm;
    case 'submitted':
      return { ...state, status: 'saving', error: null };
    case 'saved': {
      const changes = changesSince(state.changes, action.changes);
      return { changes, status: Object.keys(changes).length > 0 ? 'editing' : 'saved', error: null };
    }
    case 'refused':
      return { ...state, status: 'editing', error: action.error };
  }
}

export interface Form<Fields> extends Pick<FormState<Fields>, 'status' | 'error'> {
  readonly fields: Fields;
  /** Whether there is something to save. */
  readonly isChanged: boolean;
  readonly edit: (changes: Partial<Fields>) => void;
  readonly discard: () => void;
  /** Saves the fields. Whether they are saved; the error says why when they are not. */
  readonly submit: () => Promise<boolean>;
}

/** A form over what is saved. What is not changed in it follows that, also when it is changed elsewhere. `save` says why when it cannot. */
export function useForm<Fields extends object>(saved: Fields, save: (fields: Fields) => Promise<string | undefined>): Form<Fields> {
  const [{ changes, status, error }, dispatch] = useReducer(formReducer<Fields>, untouchedForm);
  const fields = { ...saved, ...changes };

  const submit = async (): Promise<boolean> => {
    if (status === 'saving') {
      return false;
    }
    dispatch({ type: 'submitted' });
    const refusal = await save(fields);
    dispatch(refusal === undefined ? { type: 'saved', changes } : { type: 'refused', error: refusal });
    return refusal === undefined;
  };

  return {
    fields,
    isChanged: hasChanges(saved, changes),
    status,
    error,
    edit: (next) => {
      dispatch({ type: 'edited', changes: next });
    },
    discard: () => {
      dispatch({ type: 'discarded' });
    },
    submit
  };
}
