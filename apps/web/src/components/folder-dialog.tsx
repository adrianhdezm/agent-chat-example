import { ArrowUpIcon, FolderGit2Icon, FolderIcon, HouseIcon } from 'lucide-react';
import { useReducer, useRef } from 'react';

import type { FolderListing } from '@cortex/protocol';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { useFolderListing } from '~/hooks/use-folder-listing';
import { t } from '~/i18n/i18n';

interface FolderItemProps {
  readonly entry: FolderListing['folders'][number];
  readonly onOpen: (folder: string) => void;
}

function FolderItem({ entry: { name, folder, isRepository }, onOpen }: FolderItemProps) {
  const Icon = isRepository ? FolderGit2Icon : FolderIcon;
  return (
    <li>
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        onClick={() => {
          onOpen(folder);
        }}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {isRepository && <Badge variant="secondary">Git</Badge>}
      </button>
    </li>
  );
}

interface FolderBrowserProps {
  readonly start: string;
  readonly onChoose: (folder: string) => void;
}

function FolderBrowser({ start, onChoose }: FolderBrowserProps) {
  const { listing, isLoading, error, open } = useFolderListing(start);
  const parent = listing?.parent ?? null;
  const listRef = useRef<HTMLUListElement>(null);

  const goTo = async (folder: string): Promise<void> => {
    await open(folder);
    // What was clicked may be gone with the folder it was in.
    listRef.current?.focus();
    listRef.current?.scrollTo({ top: 0 });
  };

  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={t('repositories.folders.up')}
          disabled={parent === null}
          focusableWhenDisabled
          className="aria-disabled:opacity-50"
          onClick={() => {
            if (parent !== null) {
              void goTo(parent);
            }
          }}
        >
          <ArrowUpIcon />
        </Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={t('repositories.folders.home')} onClick={() => void goTo('~')}>
          <HouseIcon />
        </Button>
        <p role="status" className="min-w-0 flex-1 pl-1 font-medium wrap-anywhere">
          {listing?.folder ?? (isLoading ? t('common.loading') : '')}
        </p>
      </div>
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <ul
        ref={listRef}
        tabIndex={-1}
        aria-label={t('repositories.folders.label')}
        aria-busy={isLoading}
        className="h-72 max-h-[45dvh] min-w-0 overflow-y-auto rounded-lg border p-1 outline-none"
      >
        {listing?.folders.map((entry) => (
          <FolderItem key={entry.folder} entry={entry} onOpen={(folder) => void goTo(folder)} />
        ))}
        {listing?.folders.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">{t('repositories.folders.empty')}</li>}
      </ul>
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>{t('common.cancel')}</DialogClose>
        <Button
          type="button"
          disabled={listing === null || isLoading}
          focusableWhenDisabled
          className="aria-disabled:opacity-50"
          onClick={() => {
            if (listing !== null) {
              onChoose(listing.folder);
            }
          }}
        >
          {t('repositories.folders.choose')}
        </Button>
      </div>
    </>
  );
}

interface FolderDialogProps extends FolderBrowserProps {
  /** What the folder is for, which names the button too. */
  readonly label: string;
}

/** A button that opens a dialog to choose a folder in, on the computer the server runs on, from `start` on. */
export function FolderDialog({ label, start, onChoose }: FolderDialogProps) {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger render={<Button type="button" variant="outline" aria-label={t('repositories.folders.browseFor', { label })} />}>
        {t('repositories.folders.browse')}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('repositories.folders.title')}</DialogTitle>
          <DialogDescription>{t('repositories.folders.hint')}</DialogDescription>
        </DialogHeader>
        <FolderBrowser
          start={start}
          onChoose={(folder) => {
            onChoose(folder);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
