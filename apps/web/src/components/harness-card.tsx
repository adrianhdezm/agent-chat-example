import type { ReactNode } from 'react';

import { HARNESS_NAME, type Harness, type HarnessId, needsSetup } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { HarnessStatusMark } from '~/components/harness-status-mark';
import { Badge } from '~/components/ui/badge';
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton } from '~/components/ui/code-block';
import { STATUS_LABEL, codexLoginCommand, describeStatus } from '~/helpers/harness.helper';

/** Where a key for each is made, and the variable it goes in. */
const KEY: Record<HarnessId, { readonly variable: string; readonly maker: string; readonly url: string }> = {
  claude: { variable: 'ANTHROPIC_API_KEY', maker: 'Claude Console', url: 'https://platform.claude.com/settings/keys' },
  codex: { variable: 'OPENAI_API_KEY', maker: 'OpenAI Platform', url: 'https://platform.openai.com/api-keys' }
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

/** Claude or Codex: whether its login works, and until one does, how to log it in. */
export function HarnessCard({ harness: { id, status, home } }: { readonly harness: Harness }) {
  const name = HARNESS_NAME[id];
  const { variable, maker, url } = KEY[id];
  return (
    <section aria-label={name} className="flex min-w-0 flex-col gap-4 rounded-xl border p-4 text-left">
      <div className="flex items-start gap-3">
        <HarnessIcon harness={id} className="mt-0.5 size-5" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="font-medium">{name}</h3>
          <p className="text-sm text-muted-foreground">{describeStatus(id, status)}</p>
        </div>
        <Badge variant={status === 'refused' ? 'destructive' : 'outline'}>
          <HarnessStatusMark status={status} />
          {STATUS_LABEL[status]}
        </Badge>
      </div>
      {needsSetup(status) && (
        <>
          {id === 'codex' && (
            <SetupStep title="With a ChatGPT plan" code={codexLoginCommand(home)}>
              Run this in the folder of Cortex, and log in with the browser. Cortex notices by itself.
            </SetupStep>
          )}
          <SetupStep title="With an API key" code={`${variable}=`}>
            Create a key in the{' '}
            <a href={url} target="_blank" rel="noreferrer">
              {maker}
            </a>
            , put it in the <code>.env</code> file in the folder of Cortex, and start Cortex again.
          </SetupStep>
        </>
      )}
    </section>
  );
}
