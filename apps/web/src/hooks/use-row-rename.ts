import { type RefCallback, type RefObject, useCallback, useReducer, useRef } from 'react';

interface RowRename {
  readonly isRenaming: boolean;
  readonly startRename: () => void;
  /** Puts the row's button back, with the focus on it when the field had it. */
  readonly endRename: () => void;
  /** The ref of the row's button, which is gone while its field is there. */
  readonly attachRow: RefCallback<HTMLButtonElement>;
}

/** Whether a row of the sidebar is being renamed, in a field that takes the place of its button. `rowRef` is what holds either. */
export function useRowRename(rowRef: RefObject<HTMLElement | null>): RowRename {
  const [isRenaming, setRenaming] = useReducer((_isRenaming: boolean, next: boolean) => next, false);
  const isRowToFocusRef = useRef(false);

  // The row is there again once the field is gone.
  const attachRow = useCallback((row: HTMLButtonElement | null) => {
    if (row && isRowToFocusRef.current) {
      isRowToFocusRef.current = false;
      row.focus();
    }
  }, []);

  return {
    isRenaming,
    startRename: () => {
      setRenaming(true);
    },
    endRename: () => {
      // The focus would go with the field, and leave who uses the keyboard at the top of the page. One who left the field has it elsewhere.
      isRowToFocusRef.current = rowRef.current?.querySelector('input') === document.activeElement;
      setRenaming(false);
    },
    attachRow
  };
}
