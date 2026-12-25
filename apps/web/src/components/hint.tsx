import type { ReactElement } from 'react';

import { Tooltip, TooltipContent } from '~/components/ui/tooltip';

interface HintProps {
  readonly title: string;
  /** What it does, when its name does not say it all. */
  readonly description?: string;
  /** The button it is about, with a `TooltipTrigger` around or in it. */
  readonly children: ReactElement;
}

/** What a button does that its own text does not say, said beside it while the pointer or the focus is on it. */
export function Hint({ title, description, children }: HintProps) {
  return (
    <Tooltip>
      {children}
      <TooltipContent className="flex-col items-start gap-0.5 py-2">
        <span className="font-medium">{title}</span>
        {description !== undefined && <span className="wrap-anywhere opacity-70">{description}</span>}
      </TooltipContent>
    </Tooltip>
  );
}
