import { useCallback, useMemo } from 'react';

import { useMessageScroller } from '~/components/ui/message-scroller';

/** The space kept above and below the messages, which is their `py-6`. */
const MARGIN = 24;

interface Reveal {
  /** Keeps the messages where they are, for a reader who turns to an element in them: they no longer follow their end. */
  readonly hold: (element: Element) => void;
  /** Scrolls the messages down just far enough to show an element in them whole, and never past the element's start. */
  readonly reveal: (element: Element) => void;
}

/** Both go through the scroller, which would otherwise put the last question back at the top, or go to the end. */
export function useReveal(): Reveal {
  const { scrollToMessage } = useMessageScroller();

  const scrollDown = useCallback(
    (element: Element, distanceIn: (view: DOMRect) => number) => {
      const item = element.closest<HTMLElement>('[data-message-id]');
      const viewport = element.closest('[data-slot=message-scroller-viewport]');
      const messageId = item?.dataset.messageId;
      if (!item || !viewport || messageId === undefined) {
        return;
      }
      const view = viewport.getBoundingClientRect();
      // The scroller aligns a message's start; this margin makes that the place `distance` further down.
      const scrollMargin = item.getBoundingClientRect().top - view.top - MARGIN - Math.max(0, distanceIn(view));
      scrollToMessage(messageId, { align: 'start', behavior: 'smooth', scrollMargin });
    },
    [scrollToMessage]
  );

  return useMemo(
    () => ({
      hold: (element) => {
        scrollDown(element, () => 0);
      },
      reveal: (element) => {
        const { top, bottom } = element.getBoundingClientRect();
        scrollDown(element, (view) => Math.min(bottom + MARGIN - view.bottom, top - MARGIN - view.top));
      }
    }),
    [scrollDown]
  );
}
