import { SettingsIcon } from 'lucide-react';

import { ConnectionStatus } from '~/components/connection-status';
import { PageLink } from '~/components/page-link';
import { SidebarMenu } from '~/components/ui/sidebar';
import { t } from '~/i18n/i18n';
import { SETTINGS_PATH } from '~/paths';

/** The row at the bottom of the sidebar: it leads to the settings, and says whether the server is reachable. */
export function SettingsLink({ onLeave }: { readonly onLeave: () => void }) {
  return (
    <div className="relative">
      <SidebarMenu>
        <PageLink path={SETTINGS_PATH} onLeave={onLeave}>
          <SettingsIcon />
          <span>{t('common.settings')}</span>
        </PageLink>
      </SidebarMenu>
      {/* Over the link and not in it, whose name would change with it. */}
      <ConnectionStatus className="pointer-events-none absolute inset-y-0 right-2" />
    </div>
  );
}
