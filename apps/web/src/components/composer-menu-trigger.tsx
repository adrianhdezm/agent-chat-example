import { ChevronDownIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import { DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { cn } from '~/lib/utils';

interface ComposerMenuTriggerProps {
  /** What the menu is about, for a screen reader: what is shown says only what is picked. */
  readonly label: string;
  readonly className?: string;
  readonly children: ReactNode;
}

/** The button in the message box that opens a menu, and shows what is picked in it. */
export function ComposerMenuTrigger({ label, className, children }: ComposerMenuTriggerProps) {
  return (
    <DropdownMenuTrigger
      render={<Button type="button" variant="ghost" />}
      className={cn('min-w-0 gap-1.5 rounded-full border-transparent px-2 text-sm text-foreground data-popup-open:bg-muted', className)}
    >
      <span className="sr-only">{label}: </span>
      {children}
      <ChevronDownIcon className="size-4 text-muted-foreground" />
    </DropdownMenuTrigger>
  );
}
