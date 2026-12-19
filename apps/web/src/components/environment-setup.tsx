import { CircleAlertIcon, LoaderCircleIcon, RotateCwIcon } from 'lucide-react';

import type { Environment } from '@cortex/protocol';

import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { useEnvironmentListActions } from '~/state/environment-list/environment-list.context';

/** How the setup of an environment goes; nothing once it is ready. */
export function EnvironmentSetup({ environment: { id, setupStatus, setupError } }: { readonly environment: Environment }) {
  const { setUp } = useEnvironmentListActions();
  if (setupStatus === 'setting_up') {
    return (
      <Alert role="status">
        <LoaderCircleIcon className="animate-spin" />
        <AlertTitle>Setting up</AlertTitle>
        <AlertDescription>
          The repositories are cloned and the script is tried out. Threads can start here once that has worked.
        </AlertDescription>
      </Alert>
    );
  }
  if (setupStatus === 'failed') {
    return (
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertTitle>The setup failed</AlertTitle>
        <AlertDescription>
          <pre className="max-h-60 w-full overflow-auto font-mono text-xs wrap-anywhere whitespace-pre-wrap">{setupError}</pre>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void setUp(id)}>
            <RotateCwIcon /> Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}
