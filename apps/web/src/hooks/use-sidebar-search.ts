import { type RefCallback, useCallback, useRef } from 'react';

import { useSidebar } from '~/components/ui/sidebar';

interface SidebarSearch {
  /** The ref of the search's input. */
  readonly attach: RefCallback<HTMLInputElement>;
  /** Puts the cursor in the search, in a sidebar opened for it when need be. */
  readonly focus: () => void;
}

export function useSidebarSearch(): SidebarSearch {
  const { setOpen, setOpenMobile } = useSidebar();
  const inputRef = useRef<HTMLInputElement>(null);
  const isAskedForRef = useRef(false);

  // On a phone the input is only there once the sidebar is open.
  const attach = useCallback((input: HTMLInputElement | null) => {
    inputRef.current = input;
    if (input && isAskedForRef.current) {
      isAskedForRef.current = false;
      input.focus();
    }
  }, []);

  const focus = (): void => {
    if (inputRef.current) {
      setOpen(true);
      // It may still be sliding in, and scrolling to it would shift the page.
      inputRef.current.focus({ preventScroll: true });
      inputRef.current.select();
    } else {
      isAskedForRef.current = true;
      setOpenMobile(true);
    }
  };

  return { attach, focus };
}
