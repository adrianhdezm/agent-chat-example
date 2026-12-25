import { XIcon } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';

import { Button } from '~/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '~/components/ui/sheet';
import { useMediaQuery } from '~/hooks/use-media-query';

interface PanelProps {
  readonly title: string;
  /** What the button that closes it is called. */
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

function PanelBeside({ title, closeLabel, onClose, children }: PanelProps) {
  // Closed with the keyboard, it gives the focus back to what opened it, as a sheet does.
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && document.activeElement === document.body) {
        opener.focus();
      }
    };
  }, []);

  return (
    <aside aria-label={title} className="flex w-1/2 max-w-3xl shrink-0 flex-col border-l">
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3">
        <h2 className="truncate text-sm font-medium">{title}</h2>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={closeLabel} onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      {children}
    </aside>
  );
}

interface SidePanelProps extends Omit<PanelProps, 'children'> {
  readonly isShown: boolean;
  /** What is in it, given whether the messages are beside it: they are under it where there is no room for both. */
  readonly children: (isBeside: boolean) => ReactNode;
}

/** What is looked at along with a thread: beside the messages, or over all of the screen where there is no room for both. */
export function SidePanel({ title, closeLabel, isShown, onClose, children }: SidePanelProps) {
  const isWide = useMediaQuery('(min-width: 64rem)');

  if (!isWide) {
    return (
      <Sheet
        open={isShown}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            onClose();
          }
        }}
      >
        <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none">
          <SheetTitle className="flex h-12 shrink-0 items-center border-b px-3 pr-12 text-sm">
            <span className="truncate">{title}</span>
          </SheetTitle>
          {children(false)}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    isShown && (
      <PanelBeside title={title} closeLabel={closeLabel} onClose={onClose}>
        {children(true)}
      </PanelBeside>
    )
  );
}
