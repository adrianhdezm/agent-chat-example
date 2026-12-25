import { useEffect, useEffectEvent, useReducer } from 'react';

/** The files that were dropped, without the folders among them, which cannot be read as one. */
function filesIn({ items }: DataTransfer): File[] {
  return [...items].flatMap((item) => (item.webkitGetAsEntry()?.isDirectory === true ? [] : (item.getAsFile() ?? [])));
}

/**
 * Takes the files that are dropped anywhere on the page, and says whether some are held over it. The whole page, as a drop beside the
 * message box would have the browser open the file in place of the app.
 */
export function useFileDrop(onDrop: (files: readonly File[]) => void): boolean {
  const [isOver, setIsOver] = useReducer((_isOver: boolean, next: boolean) => next, false);
  const drop = useEffectEvent(onDrop);

  useEffect(() => {
    const controller = new AbortController();
    const listen = (type: 'dragover' | 'dragleave' | 'drop', listener: (event: DragEvent, transfer: DataTransfer) => void): void => {
      const handle = (event: DragEvent): void => {
        // Not a text or a link that is dragged within the page.
        if (event.dataTransfer?.types.includes('Files') === true) {
          listener(event, event.dataTransfer);
        }
      };
      window.addEventListener(type, handle, { signal: controller.signal });
    };
    listen('dragover', (event, transfer) => {
      event.preventDefault();
      transfer.dropEffect = 'copy';
      setIsOver(true);
    });
    listen('dragleave', (event) => {
      // Into nothing: out of the window, and not from one element of the page to the next.
      if (event.relatedTarget === null) {
        setIsOver(false);
      }
    });
    listen('drop', (event, transfer) => {
      event.preventDefault();
      setIsOver(false);
      const files = filesIn(transfer);
      if (files.length > 0) {
        drop(files);
      }
    });
    return () => {
      controller.abort();
    };
  }, []);

  return isOver;
}
