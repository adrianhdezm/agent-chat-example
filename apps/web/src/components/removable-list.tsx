import { XIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';

interface RemovableListProps {
  /** What the items are. */
  readonly label: string;
  readonly items: readonly string[];
  /** Before each item. */
  readonly icon: ReactNode;
  readonly onRemove: (item: string) => void;
}

/** What was added to a setting, each with a button that takes it out; nothing when there is none. */
export function RemovableList({ label, items, icon, onRemove }: RemovableListProps) {
  return (
    items.length > 0 && (
      <ul aria-label={label} className="divide-y rounded-xl border">
        {items.map((item) => (
          <li
            key={item}
            className="flex items-center gap-2 py-1 pr-1 pl-3 text-sm [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
          >
            {icon}
            <span className="min-w-0 flex-1 truncate">{item}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${item}`}
              onClick={() => {
                onRemove(item);
              }}
            >
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>
    )
  );
}
