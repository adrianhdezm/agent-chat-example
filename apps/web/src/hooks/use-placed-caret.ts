import { type RefObject, useEffect, useRef } from 'react';

/**
 * Puts the caret of a text field where it is asked to be once the field has its next text. A field that is given a text puts the
 * caret at its end, which is wrong when something was put in the middle of what was typed.
 */
export function usePlacedCaret(inputRef: RefObject<HTMLTextAreaElement | null>, text: string): (caret: number) => void {
  const caretRef = useRef<number | null>(null);

  useEffect(() => {
    const caret = caretRef.current;
    if (caret !== null) {
      caretRef.current = null;
      inputRef.current?.setSelectionRange(caret, caret);
    }
  }, [inputRef, text]);

  return (caret) => {
    caretRef.current = caret;
  };
}
