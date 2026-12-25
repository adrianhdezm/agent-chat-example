import { ChevronRightIcon, ExternalLinkIcon } from 'lucide-react';

import { Button } from '~/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { t } from '~/i18n/i18n';

interface LicenseRowProps {
  readonly name: string;
  readonly version?: string;
  /** What it is under, as `MIT`. Null when it has terms of its own. */
  readonly license: string | null;
  /** Null when it comes with no text. */
  readonly text: string | null;
  /** Where to read more of it. */
  readonly url: string;
}

/** What is under a license: which one and, once it is opened, its text. */
export function LicenseRow({ name, version, license, text, url }: LicenseRowProps) {
  return (
    <Collapsible render={<li />}>
      <div className="flex items-center gap-1 pr-2 hover:bg-muted/50">
        <CollapsibleTrigger className="group flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm focus-visible:-outline-offset-2">
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-data-panel-open:rotate-90" />
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="font-medium">{name}</span>
            {version !== undefined && <span className="text-muted-foreground"> {version}</span>}
          </span>
          <span className="shrink-0 text-muted-foreground">{license ?? t('about.ownTerms')}</span>
        </CollapsibleTrigger>
        <Button
          variant="ghost"
          size="icon-sm"
          nativeButton={false}
          render={<a href={url} target="_blank" rel="noreferrer" aria-label={t('about.open', { name })} />}
        >
          <ExternalLinkIcon />
        </Button>
      </div>
      <CollapsibleContent className="border-t bg-muted/30 px-4 py-3">
        {text === null ? (
          <p className="text-sm text-muted-foreground">{t('about.noText')}</p>
        ) : (
          <pre className="font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap">{text}</pre>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
