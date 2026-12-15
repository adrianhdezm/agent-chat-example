import { useCallback } from 'react';

import { useMessageScroller } from '~/components/ui/message-scroller';

/** The space the conversation keeps above and below its messages, which is its `py-6`. */
const MARGIN = 24;

/**
 * Scrolls the conversation down just far enough to show an element of it whole, and never past the element's start. It goes through
 * the scroller, which would otherwise put the last question back at the top. Answers whether there was anything to scroll.
 */
export function useReveal(): (element: Element, behavior: ScrollBehavior) => boolean {
  const { scrollToMessage } = useMessageScroller();

  return useCallback(
    (element, behavior) => {
      const item = element.closest<HTMLElement>('[data-message-id]');
      const viewport = element.closest('[data-slot=message-scroller-viewport]');
      const messageId = item?.dataset.messageId;
      if (!item || !viewport || messageId === undefined) {
        return false;
      }
      const view = viewport.getBoundingClientRect();
      const { top, bottom } = element.getBoundingClientRect();
      const distance = Math.min(bottom + MARGIN - view.bottom, top - MARGIN - view.top);
      if (distance <= 1) {
        return false;
      }
      // The scroller aligns a message's start; this margin makes that the place `distance` further down.
      const scrollMargin = item.getBoundingClientRect().top - view.top - MARGIN - distance;
      return scrollToMessage(messageId, { align: 'start', behavior, scrollMargin });
    },
    [scrollToMessage]
  );
}
