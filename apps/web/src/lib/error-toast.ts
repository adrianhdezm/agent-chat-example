import { toast } from '~/components/ui/toast';

/** Longer than the 5 seconds a toast has by default: an error comes when nobody expects something to read. */
const ERROR_TIMEOUT_MS = 10_000;

interface ErrorToastOptions {
  readonly description?: string;
  /** Adds a button that tries again. The toast goes: it comes back if that fails too. */
  readonly retry?: { readonly label: string; readonly onClick: () => void };
}

/**
 * Says that something the user did, or that went on behind the page, failed. For what has no place of its own on the page: why a form
 * was refused, or why there is nothing to show, is said there. The same error again takes the place of the first.
 */
export function showError(title: string, { description, retry }: ErrorToastOptions = {}): void {
  toast.add({
    id: title,
    type: 'error',
    // Read out at once by a screen reader, rather than when it is done with what it is reading.
    priority: 'high',
    timeout: ERROR_TIMEOUT_MS,
    title,
    description,
    actionProps: retry && {
      children: retry.label,
      onClick: () => {
        toast.close(title);
        retry.onClick();
      }
    }
  });
}
