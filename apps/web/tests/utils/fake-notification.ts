import { vi } from 'vitest';

/** The browser's notifications, which a test allows or not, and which only keeps what it was told to show. */
export class FakeNotification {
  static permission: NotificationPermission = 'default';
  /** What the user says when they are asked. */
  static answer: NotificationPermission = 'granted';
  static shown: FakeNotification[] = [];

  readonly title: string;
  onclick: (() => void) | null = null;
  readonly close = vi.fn();

  constructor(title: string) {
    this.title = title;
    FakeNotification.shown.push(this);
  }

  static requestPermission(): Promise<NotificationPermission> {
    FakeNotification.permission = FakeNotification.answer;
    return Promise.resolve(FakeNotification.answer);
  }
}

/** Stands in for the browser's. `vi.unstubAllGlobals` gives the real one back. */
export function stubNotification(permission: NotificationPermission, answer: NotificationPermission = 'granted'): typeof FakeNotification {
  Object.assign(FakeNotification, { permission, answer, shown: [] });
  vi.stubGlobal('Notification', FakeNotification);
  return FakeNotification;
}
