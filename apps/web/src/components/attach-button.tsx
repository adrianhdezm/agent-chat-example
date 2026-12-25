import { PlusIcon } from 'lucide-react';
import { type ChangeEvent, useRef } from 'react';

import { Hint } from '~/components/hint';
import { InputGroupButton } from '~/components/ui/input-group';
import { TooltipTrigger } from '~/components/ui/tooltip';
import { t } from '~/i18n/i18n';

/** Opens the system's picker for one file or several, to go with the message. On a phone that offers its photos and its camera too. */
export function AttachButton({ onPick }: { readonly onPick: (files: readonly File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = ({ currentTarget }: ChangeEvent<HTMLInputElement>): void => {
    onPick([...(currentTarget.files ?? [])]);
    // Or picking the same file again, once it was removed, would change nothing.
    currentTarget.value = '';
  };

  return (
    <>
      <input ref={inputRef} type="file" name="files" aria-label={t('files.toAttach')} multiple hidden onChange={handleChange} />
      <Hint title={t('files.attach')} description={t('files.attachHint')}>
        <TooltipTrigger
          render={
            <InputGroupButton
              size="icon-sm"
              aria-label={t('files.attach')}
              onClick={() => {
                inputRef.current?.click();
              }}
              className="-ml-1 shrink-0 rounded-full text-foreground sm:ml-0"
            />
          }
        >
          <PlusIcon />
        </TooltipTrigger>
      </Hint>
    </>
  );
}
