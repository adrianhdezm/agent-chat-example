import { t } from '~/i18n/i18n';
import { readStored, store } from '~/lib/browser-store';

const KEY = 'cortex.notifications';

/** Whether this browser tells of an agent that finished: `blocked` when it was told not to, `unavailable` when it cannot. */
export type NotificationSetting = 'on' | 'off' | 'blocked' | 'unavailable';

interface Told {
  readonly title: string;
  readonly body: string;
  /** What it is about: another one about the same takes its place, also from another tab. */
  readonly tag: string;
  readonly onClick?: () => void;
}

export function notificationSetting(): NotificationSetting {
  if (!('Notification' in window)) {
    return 'unavailable';
  }
  if (Notification.permission === 'denied') {
    return 'blocked';
  }
  return Notification.permission === 'granted' && readStored(KEY) === 'on' ? 'on' : 'off';
}

/** Shows a notification, whatever the setting says. False when the browser has them and yet shows none, as Chrome on Android. */
function show({ title, body, tag, onClick }: Told): boolean {
  try {
    const notification = new Notification(title, { body, tag, icon: '/icon.svg' });
    notification.onclick = () => {
      window.focus();
      onClick?.();
      notification.close();
    };
    return true;
  } catch (err) {
    console.warn('The browser showed no notification', err);
    return false;
  }
}

/** Tells the user something, if they turned notifications on. */
export function notify(told: Told): void {
  if (notificationSetting() === 'on') {
    show(told);
  }
}

/** Turns notifications on, once the user allows them, with a first one that shows what they are like. Gives how that ended. */
export async function turnOnNotifications(): Promise<NotificationSetting> {
  if (!('Notification' in window)) {
    return 'unavailable';
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return notificationSetting();
  }
  if (!show({ title: t('notifications.on'), body: t('notifications.onHint'), tag: KEY })) {
    return 'unavailable';
  }
  store(KEY, 'on');
  return 'on';
}

export function turnOffNotifications(): NotificationSetting {
  store(KEY, null);
  return notificationSetting();
}
