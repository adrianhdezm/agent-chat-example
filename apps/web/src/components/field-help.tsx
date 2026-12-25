import { CircleQuestionMarkIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

interface FieldHelpProps {
  /** What it explains, by the name on the screen. */
  readonly about: string;
  readonly children: ReactNode;
}

/** What is good to know about a field and not needed to fill it in: behind a question mark, on hover, or on a tap where nothing hovers. */
export function FieldHelp({ about, children }: FieldHelpProps) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        render={<Button type="button" variant="ghost" size="icon-xs" aria-label={`About ${about}`} className="text-muted-foreground" />}
      >
        <CircleQuestionMarkIcon />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 text-sm">
        {children}
      </PopoverContent>
    </Popover>
  );
}
