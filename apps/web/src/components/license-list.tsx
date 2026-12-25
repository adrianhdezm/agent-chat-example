import { SearchIcon } from 'lucide-react';
import { useId, useReducer } from 'react';

import type { PackageLicense } from '@cortex/protocol';

import { LicenseRow } from '~/components/license-row';
import { InputGroup, InputGroupAddon, InputGroupInput } from '~/components/ui/input-group';
import { t } from '~/i18n/i18n';
import { hasEveryWord } from '~/lib/has-every-word';

/** The packages Cortex uses, each with its license, and a search over both. */
export function LicenseList({ packages }: { readonly packages: readonly PackageLicense[] }) {
  const [search, setSearch] = useReducer((_search: string, next: string) => next, '');
  const titleId = useId();
  const found = packages.filter(({ name, license }) => hasEveryWord(`${name} ${license ?? t('about.ownTerms')}`, search));
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div>
        <h3 id={titleId} className="text-sm font-medium">
          {t('about.licenses')}
        </h3>
        <p className="text-sm text-muted-foreground">{t('about.licensesHint', { count: packages.length })}</p>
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
      {found.length === 0 ? (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {t('about.noneFound')}
        </p>
      ) : (
        <ul aria-labelledby={titleId} className="divide-y overflow-hidden rounded-xl border">
          {found.map(({ name, version, license, text }) => (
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
      )}
    </section>
  );
}
