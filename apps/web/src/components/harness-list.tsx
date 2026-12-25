import { RefreshCwIcon } from 'lucide-react';
import { useReducer } from 'react';

import type { Harnesses } from '@cortex/protocol';

import { HarnessCard } from '~/components/harness-card';
import { Button } from '~/components/ui/button';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { useAgentListActions } from '~/state/agent-list/agent-list.context';

/** What threads can run on, each with how its login stands and how to log it in, and a button that tries the logins again. */
export function HarnessList({ harnesses: { harnesses } }: { readonly harnesses: Harnesses }) {
  const { checkHarnesses } = useAgentListActions();
  const [isChecking, setChecking] = useReducer((_isChecking: boolean, next: boolean) => next, false);

  const check = async (): Promise<void> => {
    setChecking(true);
    await checkHarnesses();
    setChecking(false);
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {harnesses.map((harness) => (
        <HarnessCard key={harness.id} harness={harness} />
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isChecking}
        focusableWhenDisabled
        className="self-start aria-disabled:opacity-50"
        onClick={() => void check()}
      >
        <RefreshCwIcon className={cn(isChecking && 'animate-spin motion-reduce:animate-none')} />
        {t('harness.checkAgain')}
      </Button>
    </div>
  );
}
