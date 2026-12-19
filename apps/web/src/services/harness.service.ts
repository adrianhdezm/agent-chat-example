import { type Harnesses, harnessesSchema } from '@cortex/protocol';

import { api } from '~/services/api-client';

export function fetchHarnesses(): Promise<Harnesses> {
  return api.get('/harnesses', harnessesSchema);
}
