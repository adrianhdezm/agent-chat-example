import {
  type Environment,
  type EnvironmentVariable,
  MAX_DESCRIPTION_LENGTH,
  MAX_SCRIPT_LENGTH,
  type NewEnvironment,
  environmentVariableSchema,
  newEnvironmentSchema
} from '@cortex/protocol';

/** An environment as the form shows it. */
export interface EnvironmentFieldValues {
  readonly name: string;
  readonly description: string;
  readonly variables: readonly EnvironmentVariable[];
  /** By their full names. */
  readonly repositories: readonly string[];
  readonly setupScript: string;
  readonly allowedWebsites: readonly string[];
}

/** What the form starts from. */
export function fieldsOf(environment?: Environment): EnvironmentFieldValues {
  return {
    name: environment?.name ?? '',
    description: environment?.description ?? '',
    variables: environment?.variables ?? [],
    repositories: environment?.repositories.map(({ fullName }) => fullName) ?? [],
    setupScript: environment?.setupScript ?? '',
    allowedWebsites: environment?.allowedWebsites ?? []
  };
}

/** What is wrong with the first variable that has something wrong. */
function variableError(variables: readonly EnvironmentVariable[]): string | undefined {
  const errors = variables.map((variable, index) => {
    const message = environmentVariableSchema.safeParse(variable).error?.issues[0]?.message;
    return message === undefined ? undefined : `${variable.name.trim() || `Variable ${String(index + 1)}`}: ${message}`;
  });
  return errors.find((error) => error !== undefined);
}

/** The environment the form describes, or why it is none. */
export function readFields(fields: EnvironmentFieldValues): NewEnvironment | string {
  const parsed = newEnvironmentSchema.safeParse(fields);
  if (parsed.success) {
    return parsed.data;
  }
  const [issue] = parsed.error.issues;
  switch (issue?.path[0]) {
    case 'name':
      return 'Give the environment a name of up to 50 characters.';
    case 'description':
      return `The description is too long. The limit is ${MAX_DESCRIPTION_LENGTH.toLocaleString('en')} characters.`;
    case 'setupScript':
      return `The setup script is too long. The limit is ${MAX_SCRIPT_LENGTH.toLocaleString('en')} characters.`;
    case 'repositories':
    case 'allowedWebsites':
      return issue.message;
    case 'variables':
      return variableError(fields.variables) ?? issue.message;
    default:
      return 'This environment cannot be saved.';
  }
}
