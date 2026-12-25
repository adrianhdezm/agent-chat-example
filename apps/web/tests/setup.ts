import { afterEach } from 'vitest';

import '~/app.css';

// What one test leaves in the message box would be there in the next.
afterEach(() => {
  window.localStorage.clear();
});
