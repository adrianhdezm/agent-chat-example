import { type SubmitEvent, useEffect, useId, useReducer, useRef } from 'react';

import { type Agent, type HarnessId, MAX_INSTRUCTIONS_LENGTH, type NewAgent, harnessIdSchema, newAgentSchema } from '@agent-chat/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Textarea } from '~/components/ui/textarea';
import { useAgentList } from '~/contexts/agent-list-context';
import { isAvailable } from '~/lib/agent-list';
import { HARNESS_NAME } from '~/lib/harness-name';

interface FormState {
  readonly name: string;
  readonly harness: HarnessId;
  /** Empty for the harness's default. */
  readonly model: string;
  readonly instructions: string;
  readonly isSaving: boolean;
  readonly error: string | null;
}

type Fields = Pick<FormState, 'name' | 'harness' | 'model' | 'instructions'>;

type FormAction =
  | { readonly type: 'edited'; readonly changes: Partial<Fields> }
  | { readonly type: 'submitted' }
  | { readonly type: 'refused'; readonly error: string };

function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'edited':
      return { ...state, ...action.changes };
    case 'submitted':
      return { ...state, isSaving: true, error: null };
    case 'refused':
      return { ...state, isSaving: false, error: action.error };
  }
}

const FIELD_ERROR: Record<keyof NewAgent, string> = {
  name: 'Give the agent a name of up to 50 characters.',
  harness: 'Pick what it runs on.',
  model: 'Write the model as its maker names it, without spaces.',
  instructions: `The instructions are too long. The limit is ${MAX_INSTRUCTIONS_LENGTH.toLocaleString('en')} characters.`
};

/** The agent the form describes, or why it is none. */
function readForm({ name, harness, model, instructions }: FormState): NewAgent | string {
  const parsed = newAgentSchema.safeParse({ name, harness, model: model.trim() === '' ? null : model, instructions });
  if (parsed.success) {
    return parsed.data;
  }
  const field = newAgentSchema.keyof().safeParse(parsed.error.issues[0]?.path[0]);
  return field.success ? FIELD_ERROR[field.data] : 'This agent cannot be saved.';
}

interface FieldsProps {
  readonly fields: Fields;
  readonly onEdit: (changes: Partial<Fields>) => void;
}

function HarnessField({ fields, onEdit }: FieldsProps) {
  const { harnesses } = useAgentList();
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Runs on</Label>
      <Select
        name="harness"
        value={fields.harness}
        onValueChange={(next) => {
          const harness = harnessIdSchema.safeParse(next);
          if (harness.success) {
            onEdit({ harness: harness.data });
          }
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            <HarnessIcon harness={fields.harness} />
            {HARNESS_NAME[fields.harness]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {harnessIdSchema.options.map((harness) => (
            <SelectItem key={harness} value={harness}>
              <HarnessIcon harness={harness} className="mt-0.5" />
              {HARNESS_NAME[harness]}
              {!isAvailable({ harness }, harnesses) && <span className="text-muted-foreground"> Not set up</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function AgentFields({ fields, onEdit }: FieldsProps) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            ref={nameRef}
            id={`${id}-name`}
            name="name"
            autoComplete="off"
            placeholder="Release writer"
            value={fields.name}
            onChange={(event) => {
              onEdit({ name: event.target.value });
            }}
          />
        </div>
        <HarnessField fields={fields} onEdit={onEdit} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-model`}>Model</Label>
        <Input
          id={`${id}-model`}
          name="model"
          autoComplete="off"
          spellCheck={false}
          placeholder={`${HARNESS_NAME[fields.harness]}'s default`}
          value={fields.model}
          onChange={(event) => {
            onEdit({ model: event.target.value });
          }}
        />
      </div>
      <div className="flex min-h-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-instructions`}>Instructions</Label>
        <Textarea
          id={`${id}-instructions`}
          name="instructions"
          autoComplete="off"
          placeholder="You write release notes. Keep them short, and group them by what changed for the reader."
          value={fields.instructions}
          onChange={(event) => {
            onEdit({ instructions: event.target.value });
          }}
          className="max-h-[40dvh] min-h-40"
        />
      </div>
    </>
  );
}

interface AgentFormProps {
  /** The agent to change; none to make a new one. */
  readonly agent?: Agent | undefined;
  readonly onDone: () => void;
}

/** Makes an agent, or changes one. */
export function AgentForm({ agent, onDone }: AgentFormProps) {
  const { harnesses, save } = useAgentList();
  const [state, dispatch] = useReducer(formReducer, {
    name: agent?.name ?? '',
    harness: agent?.harness ?? harnesses?.defaultHarness ?? 'claude',
    model: agent?.model ?? '',
    instructions: agent?.instructions ?? '',
    isSaving: false,
    error: null
  });

  const submit = async (): Promise<void> => {
    const input = readForm(state);
    if (typeof input === 'string') {
      dispatch({ type: 'refused', error: input });
      return;
    }
    dispatch({ type: 'submitted' });
    const refusal = await save(input, agent?.id);
    if (refusal === undefined) {
      onDone();
    } else {
      dispatch({ type: 'refused', error: refusal });
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (!state.isSaving) {
      void submit();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-4">
      <AgentFields
        fields={state}
        onEdit={(changes) => {
          dispatch({ type: 'edited', changes });
        }}
      />
      {agent && <p className="text-muted-foreground">Changes apply to new threads. Threads already using {agent.name} stay as they are.</p>}
      {state.error !== null && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={state.isSaving} focusableWhenDisabled>
          {agent ? 'Save' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
