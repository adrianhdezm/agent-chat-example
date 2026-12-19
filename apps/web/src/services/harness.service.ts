import { type Harnesses, harnessesSchema } from '@cortex/protocol';

import { httpClient } from '~/lib/http-client';

export function fetchHarnesses(): Promise<Harnesses> {
  return httpClient.get('/api/harnesses', harnessesSchema);
}
