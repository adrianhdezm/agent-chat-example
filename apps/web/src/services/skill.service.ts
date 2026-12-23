import { type NewSkill, type Skill, type SkillVersion, skillSchema, skillVersionSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about skills. */
export class SkillService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<Skill[]> {
    return this.#http.get('/api/skills', skillSchema.array());
  }

  /** What the skill said at each time, the latest first. */
  versions(skillId: string): Promise<SkillVersion[]> {
    return this.#http.get(`/api/skills/${skillId}/versions`, skillVersionSchema.array());
  }

  create(input: NewSkill): Promise<Skill> {
    return this.#http.post('/api/skills', skillSchema, input);
  }

  update(skillId: string, input: NewSkill): Promise<Skill> {
    return this.#http.patch(`/api/skills/${skillId}`, skillSchema, input);
  }

  delete(skillId: string): Promise<void> {
    return this.#http.delete(`/api/skills/${skillId}`);
  }
}
