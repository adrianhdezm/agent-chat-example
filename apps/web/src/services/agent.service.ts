import { type Agent, type NewAgent, agentSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about agents. */
export class AgentService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<Agent[]> {
    return this.#http.get('/api/agents', agentSchema.array());
  }

  create(input: NewAgent): Promise<Agent> {
    return this.#http.post('/api/agents', agentSchema, input);
  }

  update(agentId: string, input: NewAgent): Promise<Agent> {
    return this.#http.patch(`/api/agents/${agentId}`, agentSchema, input);
  }

  delete(agentId: string): Promise<void> {
    return this.#http.delete(`/api/agents/${agentId}`);
  }
}
