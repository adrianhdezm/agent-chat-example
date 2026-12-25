import { CpuIcon, InfoIcon, KeyRoundIcon, SlidersHorizontalIcon } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';

import { PageHeader } from '~/components/page-header';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { ABOUT_PATH, ACCESS_TOKENS_PATH, HARNESSES_PATH, SETTINGS_PATH } from '~/paths';

const PARTS = [
  { path: SETTINGS_PATH, name: 'common.general', Icon: SlidersHorizontalIcon },
  { path: HARNESSES_PATH, name: 'harness.runners', Icon: CpuIcon },
  { path: ACCESS_TOKENS_PATH, name: 'common.tokens', Icon: KeyRoundIcon },
  { path: ABOUT_PATH, name: 'common.about', Icon: InfoIcon }
] as const;

/** What every part of the settings has around it: the links to the others, beside it or, on a narrow screen, above it. */
export function SettingsLayout() {
  return (
    <>
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">{t('common.settings')}</h1>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6 lg:flex-row lg:gap-10">
          <nav aria-label={t('common.settings')} className="flex shrink-0 flex-wrap gap-1 lg:w-44 lg:flex-col">
            {PARTS.map(({ path, name, Icon }) => (
              <NavLink
                key={path}
                to={path}
                end
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-md px-3 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                    isActive ? 'bg-muted font-medium' : 'text-muted-foreground'
                  )
                }
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {t(name)}
              </NavLink>
            ))}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <Outlet />
          </div>
        </div>
      </div>
    </>
  );
}
