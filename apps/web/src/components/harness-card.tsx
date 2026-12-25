import { ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { HARNESS_NAME, type Harness, type HarnessId, needsSetup } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { HarnessStatusMark } from '~/components/harness-status-mark';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton } from '~/components/ui/code-block';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { STATUS_LABEL, codexLoginCommand, describeStatus } from '~/helpers/harness.helper';

interface Access {
  readonly key: { readonly variable: string; readonly maker: string; readonly url: string };
  /** What a gateway has to speak, how its address ends, and the variables it goes in. */
  readonly gateway: { readonly api: string; readonly address: string; readonly variables: readonly string[] };
}

/** What the `.env` file takes for each: a key of its maker, or a gateway and what that asks for. */
const ACCESS: Record<HarnessId, Access> = {
  claude: {
    key: { variable: 'ANTHROPIC_API_KEY', maker: 'Claude Console', url: 'https://platform.claude.com/settings/keys' },
    gateway: { api: 'Anthropic API', address: 'without /v1', variables: ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN'] }
  },
  codex: {
    key: { variable: 'OPENAI_API_KEY', maker: 'OpenAI Platform', url: 'https://platform.openai.com/api-keys' },
    gateway: {
      api: 'OpenAI Responses API',
      address: 'usually with /v1 at its end',
      variables: ['CODEX_BASE_URL', 'OPENAI_API_KEY', 'CODEX_GATEWAY_NAME']
    }
  }
};

interface StepProps {
  readonly title: string;
  readonly code: string;
  readonly children: ReactNode;
}

/** One way to log a harness in: what to do, and what to copy for it. */
function SetupStep({ title, code, children }: StepProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h4 className="text-sm font-medium">{title}</h4>
      <p className="text-sm text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-foreground">{children}</p>
      <CodeBlock size="sm">
        <CodeBlockActions className="[[data-slot=code-block]>&]:opacity-100">
          <CodeBlockCopyButton value={code} aria-label={`Copy: ${title}`} />
        </CodeBlockActions>
        <CodeBlockContent wrap className="wrap-anywhere group-data-[size=sm]/code-block:pe-10">
          {code}
        </CodeBlockContent>
      </CodeBlock>
    </div>
  );
}

/** Every way to log a harness in. */
function SetupSteps({ harness: { id, home } }: { readonly harness: Harness }) {
  const { key, gateway } = ACCESS[id];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {id === 'codex' && (
        <SetupStep title="With a ChatGPT plan" code={codexLoginCommand(home)}>
          Run this in the folder of Cortex, and log in with the browser. Cortex notices by itself.
        </SetupStep>
      )}
      <SetupStep title="With an API key" code={`${key.variable}=`}>
        Create a key in the{' '}
        <a href={key.url} target="_blank" rel="noreferrer">
          {key.maker}
        </a>
        , put it in the <code>.env</code> file in the folder of Cortex, and start Cortex again.
      </SetupStep>
      <SetupStep title="Through a gateway" code={gateway.variables.map((variable) => `${variable}=`).join('\n')}>
        For one that speaks the {gateway.api}. Put its address, {gateway.address}, and the key it gave you in the same <code>.env</code>{' '}
        file, and start Cortex again.
        {id === 'codex' && ' The name is optional: it is what Codex calls the gateway, as in its errors.'}
      </SetupStep>
    </div>
  );
}

/** Claude or Codex: whether its login works, and how to log it in, which is folded away while there is no need to. */
export function HarnessCard({ harness }: { readonly harness: Harness }) {
  const { id, status } = harness;
  const name = HARNESS_NAME[id];
  return (
    <section aria-label={name} className="flex min-w-0 flex-col gap-4 rounded-xl border p-4 text-left">
      <div className="flex items-start gap-3">
        <HarnessIcon harness={id} className="mt-0.5 size-5" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="font-medium">{name}</h3>
          {status !== 'ready' && <p className="text-sm text-muted-foreground">{describeStatus(id, status)}</p>}
        </div>
        <Badge variant={status === 'refused' ? 'destructive' : 'outline'}>
          <HarnessStatusMark status={status} />
          {STATUS_LABEL[status]}
        </Badge>
      </div>
      {needsSetup(status) ? (
        <SetupSteps harness={harness} />
      ) : (
        <Collapsible className="flex min-w-0 flex-col gap-4">
          <CollapsibleTrigger
            render={<Button type="button" variant="ghost" size="sm" className="group/setup -ml-2.5 self-start text-muted-foreground" />}
          >
            <ChevronRightIcon className="transition-transform group-aria-expanded/setup:rotate-90 motion-reduce:transition-none" />
            Connect another way
          </CollapsibleTrigger>
          <CollapsibleContent>
            <SetupSteps harness={harness} />
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  );
}
