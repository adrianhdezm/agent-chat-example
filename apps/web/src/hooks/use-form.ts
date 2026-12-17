import { useReducer } from 'react';

import { type FormState, formReducer, hasChanges, untouchedForm } from '~/lib/form';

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
