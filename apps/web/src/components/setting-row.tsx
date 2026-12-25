import type { ReactNode } from 'react';

import { Label } from '~/components/ui/label';

interface SettingRowProps {
  /** The id of the control, which the label names and the description describes, as `<id>-description`. */
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly children: ReactNode;
}

/** A setting: what it is called and does, and its control beside that or, on a narrow screen, below. */
export function SettingRow({ id, label, description, children }: SettingRowProps) {
  return (
    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-description`} className="text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </div>
  );
}
