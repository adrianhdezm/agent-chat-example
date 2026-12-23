import { cn } from 'cn';

import type { ModelId } from '@cortex/protocol';

import { Button } from '~/components/ui/button';

interface ModelSwitchProps {
  readonly model: ModelId;
  /** Takes the switch back, while no message has run on the model: a switch that happened has none. */
  readonly onUndo?: (() => void) | undefined;
  readonly className?: string | undefined;
}

/**
 * The line across a thread where its model changes, which names the model: above the message that first ran on it, or at the end
 * of the thread for one that is picked and waits for the next message.
 */
export function ModelSwitch({ model, onUndo, className }: ModelSwitchProps) {
  return (
    <div className={cn('flex items-center gap-3 text-sm text-muted-foreground', className)}>
      <span aria-hidden className="wavy-rule min-w-4 flex-1" />
      <span className="truncate">Switched to {model}</span>
      {onUndo && (
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={onUndo}
          className="h-auto p-0 text-muted-foreground underline hover:text-foreground"
        >
          Undo
        </Button>
      )}
      <span aria-hidden className="wavy-rule min-w-4 flex-1" />
    </div>
  );
}
