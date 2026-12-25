import { cn } from 'cn';

import { Button } from '~/components/ui/button';
import { type RunChange, formatRunChange } from '~/helpers/run.helper';
import { t } from '~/i18n/i18n';

interface ModelSwitchProps {
  /** What the thread is switched to: the model, the effort, or both. */
  readonly change: RunChange;
  /** Takes the switch back, while no message has run with it: a switch that happened has none. */
  readonly onUndo?: (() => void) | undefined;
  readonly className?: string | undefined;
}

/**
 * The line across a thread where its model or its effort changes, which names what it changes to: above the message that first ran
 * with it, or at the end of the thread for what is picked and waits for the next message.
 */
export function ModelSwitch({ change, onUndo, className }: ModelSwitchProps) {
  return (
    <div className={cn('flex items-center gap-3 text-sm text-muted-foreground', className)}>
      <span aria-hidden className="wavy-rule min-w-4 flex-1" />
      <span className="truncate">{t('run.switchedTo', { run: formatRunChange(change) })}</span>
      {onUndo && (
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={onUndo}
          className="h-auto p-0 text-muted-foreground underline hover:text-foreground"
        >
          {t('run.undo')}
        </Button>
      )}
      <span aria-hidden className="wavy-rule min-w-4 flex-1" />
    </div>
  );
}
