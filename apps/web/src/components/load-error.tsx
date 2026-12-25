import { useReducer } from 'react';

import { Alert, AlertAction, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { t } from '~/i18n/i18n';

interface LoadErrorProps {
  readonly error: string;
  /** Tries again. Once that works, this goes. */
  readonly onRetry: () => Promise<unknown>;
  readonly className?: string;
}

/** Stands where something would be that could not be loaded. */
export function LoadError({ error, onRetry, className }: LoadErrorProps) {
  const [isRetrying, setRetrying] = useReducer((_isRetrying: boolean, next: boolean) => next, false);

  const retry = async (): Promise<void> => {
    setRetrying(true);
    await onRetry();
    setRetrying(false);
  };

  return (
    <Alert variant="destructive" className={className}>
      <AlertDescription>{error}</AlertDescription>
      <AlertAction className="top-1.5">
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={isRetrying}
          focusableWhenDisabled
          className="aria-disabled:opacity-50"
          onClick={() => void retry()}
        >
          {t('common.retry')}
        </Button>
      </AlertAction>
    </Alert>
  );
}
