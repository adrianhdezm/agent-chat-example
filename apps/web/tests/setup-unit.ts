import { vi } from 'vitest';

// Node asks for the language of the computer, and the tests read English. A browser of Playwright's asks for English by itself.
vi.stubGlobal('navigator', { languages: ['en-US'] });
