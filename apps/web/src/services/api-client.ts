import { createHttpClient } from '~/lib/http-client';

/** The app's own server, which every service talks to. */
export const api = createHttpClient('/api');
