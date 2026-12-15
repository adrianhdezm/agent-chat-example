import { useEffect, useEffectEvent } from 'react';

const IS_MAC = navigator.userAgent.includes('Mac');

/** A letter pressed with Command on a Mac and with Control elsewhere, where Control on a Mac edits text. */
export interface Shortcut {
  /** In upper case. */
  readonly key: string;
  readonly withShift: boolean;
}

/** The shortcut as it is shown: `⇧⌘O` or `Ctrl+Shift+O`. */
export function shortcutLabel({ key, withShift }: Shortcut): string {
  return IS_MAC ? `${withShift ? '⇧' : ''}⌘${key}` : `Ctrl+${withShift ? 'Shift+' : ''}${key}`;
}

/** The shortcut as `aria-keyshortcuts` takes it. */
export function ariaShortcut({ key, withShift }: Shortcut): string {
  return `${IS_MAC ? 'Meta' : 'Control'}+${withShift ? 'Shift+' : ''}${key}`;
}

/** Calls `onPress` when the shortcut is pressed anywhere on the page, in place of what the browser does with it. */
export function useShortcut({ key, withShift }: Shortcut, onPress: () => void): void {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    const hasModifier = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (event.key.toUpperCase() !== key || event.shiftKey !== withShift || event.altKey || !hasModifier) {
      return;
    }
    event.preventDefault();
    // Held down, the key repeats.
    if (!event.repeat) {
      onPress();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      handleKeyDown(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, []);
}
