import type { Environment } from '@cortex/protocol';

import { type EnvironmentFieldValues, fieldsOf, readFields } from '~/helpers/environment-form.helper';
import { type Form, useForm } from '~/hooks/use-form';
import { useEnvironmentListActions } from '~/state/environment-list/environment-list.context';

/** The form that makes an environment, or changes the one given. `onCreated` is told of a new one. */
export function useEnvironmentForm(environment?: Environment, onCreated?: (created: Environment) => void): Form<EnvironmentFieldValues> {
  const { save } = useEnvironmentListActions();
  return useForm(fieldsOf(environment), async (fields) => {
    const input = readFields(fields);
    if (typeof input === 'string') {
      return input;
    }
    const saved = await save(input, environment?.id);
    if (typeof saved === 'string') {
      return saved;
    }
    if (!environment) {
      onCreated?.(saved);
    }
    return undefined;
  });
}
