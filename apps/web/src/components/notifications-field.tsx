import { useId, useReducer } from 'react';

import { SettingRow } from '~/components/setting-row';
import { Switch } from '~/components/ui/switch';
import { type NotificationSetting, notificationSetting, turnOffNotifications, turnOnNotifications } from '~/helpers/notification.helper';

const WHAT = 'When an agent finishes while Cortex is out of sight. Only in this browser.';

const DESCRIPTION: Record<NotificationSetting, string> = {
  on: WHAT,
  off: WHAT,
  blocked: 'This browser blocks notifications from Cortex. Allow them for this site in its settings, then reload the page.',
  unavailable: 'This browser cannot show notifications from Cortex.'
};

/** Whether this browser tells of an agent that finished while nobody looked. */
export function NotificationsField() {
  const [setting, change] = useReducer((_setting: NotificationSetting, next: NotificationSetting) => next, undefined, notificationSetting);
  const id = useId();

  const handleChange = async (isOn: boolean): Promise<void> => {
    change(isOn ? await turnOnNotifications() : turnOffNotifications());
  };

  return (
    <SettingRow id={id} label="Notifications" description={DESCRIPTION[setting]}>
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
