import { useEffect } from 'react';

/**
 * Has a file that is dropped where nothing takes it do nothing: the browser would open it in place of the app. What takes files, as
 * `use-file-drop.ts`, may listen before or after this.
 */
export function useStrayFileDrop(): void {
  useEffect(() => {
    const controller = new AbortController();
    const refuse = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes('Files') === true && !event.defaultPrevented) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'none';
      }
    };
    window.addEventListener('dragover', refuse, { signal: controller.signal });
    window.addEventListener('drop', refuse, { signal: controller.signal });
    return () => {
      controller.abort();
    };
  }, []);
}
