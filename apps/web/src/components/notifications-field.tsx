import { useId, useReducer } from 'react';

import { SettingRow } from '~/components/setting-row';
import { Switch } from '~/components/ui/switch';
import { type NotificationSetting, notificationSetting, turnOffNotifications, turnOnNotifications } from '~/helpers/notification.helper';
import { t } from '~/i18n/i18n';

const DESCRIPTION = {
  on: 'notifications.hint',
  off: 'notifications.hint',
  blocked: 'notifications.blocked',
  unavailable: 'notifications.unavailable'
} as const satisfies Record<NotificationSetting, string>;

/** Whether this browser tells of an agent that finished while nobody looked. */
export function NotificationsField() {
  const [setting, change] = useReducer((_setting: NotificationSetting, next: NotificationSetting) => next, undefined, notificationSetting);
  const id = useId();

  const handleChange = async (isOn: boolean): Promise<void> => {
    change(isOn ? await turnOnNotifications() : turnOffNotifications());
  };

  return (
    <SettingRow id={id} label={t('notifications.label')} description={t(DESCRIPTION[setting])}>
      <Switch
        id={id}
        aria-describedby={`${id}-description`}
        checked={setting === 'on'}
        disabled={setting === 'blocked' || setting === 'unavailable'}
        onCheckedChange={(isOn) => void handleChange(isOn)}
      />
    </SettingRow>
  );
}
