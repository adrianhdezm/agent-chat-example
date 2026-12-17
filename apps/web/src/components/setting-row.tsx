import { ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';

interface SettingRowProps {
  readonly title: string;
  /** What is set, at a glance. */
  readonly summary: string;
  readonly children: ReactNode;
}

/** A setting on one line that says what it is set to, and opens to change it. */
export function SettingRow({ title, summary, children }: SettingRowProps) {
  return (
    <Collapsible className="rounded-xl border">
      <CollapsibleTrigger className="group flex w-full items-center gap-3 rounded-xl p-4 text-left hover:bg-muted/50">
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-medium">{title}</span>
          <span className="block truncate text-muted-foreground">{summary}</span>
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 px-4 pb-4">{children}</CollapsibleContent>
    </Collapsible>
  );
}
