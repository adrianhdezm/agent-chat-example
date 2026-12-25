import { ChevronRightIcon, SearchIcon } from 'lucide-react';
import { useId, useReducer } from 'react';

import type { PackageLicense } from '@cortex/protocol';

import { LicenseRow } from '~/components/license-row';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { InputGroup, InputGroupAddon, InputGroupInput } from '~/components/ui/input-group';
import { t } from '~/i18n/i18n';
import { hasEveryWord } from '~/lib/has-every-word';

function PackageRows({ label, packages }: { readonly label: string; readonly packages: readonly PackageLicense[] }) {
  return (
    <ul aria-label={label} className="divide-y overflow-hidden rounded-xl border">
      {packages.map(({ name, version, license, text }) => (
        <LicenseRow
          key={`${name}@${version}`}
          name={name}
          version={version}
          license={license}
          text={text}
          url={`https://www.npmjs.com/package/${name}/v/${version}`}
        />
      ))}
    </ul>
  );
}

/** The packages Cortex uses, each with its license: its own choices, and folded under them what those use. A search goes over all. */
export function LicenseList({ packages }: { readonly packages: readonly PackageLicense[] }) {
  const [search, setSearch] = useReducer((_search: string, next: string) => next, '');
  const titleId = useId();
  const isSearching = search.trim() !== '';
  const direct = packages.filter(({ isDirect }) => isDirect);
  const others = packages.filter(({ isDirect }) => !isDirect);
  const found = packages.filter(({ name, license }) => hasEveryWord(`${name} ${license ?? t('about.ownTerms')}`, search));
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div>
        <h3 id={titleId} className="text-sm font-medium">
          {t('about.licenses')}
        </h3>
        <p className="text-sm text-muted-foreground">{t('about.licensesHint')}</p>
      </div>
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          name="license-search"
          autoComplete="off"
          aria-label={t('about.search')}
          placeholder={t('about.search')}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      </InputGroup>
      {isSearching && found.length === 0 && (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {t('about.noneFound')}
        </p>
      )}
      {isSearching && found.length > 0 && <PackageRows label={t('about.licenses')} packages={found} />}
      {!isSearching && (
        <>
          <PackageRows label={t('about.licenses')} packages={direct} />
          <Collapsible className="flex flex-col gap-3">
            <CollapsibleTrigger className="group flex items-center gap-2 self-start rounded-md px-3 py-1.5 text-sm hover:bg-muted">
              <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-data-panel-open:rotate-90" />
              {t('about.others', { count: others.length })}
            </CollapsibleTrigger>
            <CollapsibleContent>
              <PackageRows label={t('about.others', { count: others.length })} packages={others} />
            </CollapsibleContent>
          </Collapsible>
        </>
      )}
    </section>
  );
}
