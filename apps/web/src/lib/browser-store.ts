/**
 * What the browser keeps for this app from one visit to the next. A browser can refuse, as one that is full or keeps nothing for
 * anyone: what is kept here is a convenience, so nobody is told, and reading finds nothing.
 */
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps the value; with null, keeps none any more. */
export function store(key: string, value: string | null): void {
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch (err) {
    console.warn('The browser did not keep a value', err);
  }
}

/** Calls `onChange` each time another tab keeps something else under the key, or no more. What it gives ends that. */
export function watchStored(key: string, onChange: () => void): () => void {
  const listener = (event: StorageEvent): void => {
    // Without a key, all of it was cleared.
    if (event.key === key || event.key === null) {
      onChange();
    }
  };
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener('storage', listener);
  };
}

/** The keys of what is kept that start with the text. */
export function storedKeys(prefix: string): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}
