import { codexResumeDataSchema } from '../helpers/codex-event.helper.ts';
import type { AgentHarness } from '../models/agent.model.ts';
import { CodexAppServer } from './codex-app-server.service.ts';
import { type CodexServerPool, CodexStreamingSession } from './codex-streaming-session.service.ts';

/** What `codex-agent.service.ts` turns off and on too; see there for why. */
const CONFIG = ['features.apps=false', 'features.plugins=false', 'skills.include_instructions=false', 'web_search="live"'];

/**
 * A prototype of the Codex harness over `codex app-server`, which unlike `codex exec` gives a reply as it is written. One server runs
 * every thread, from the first session to the last. The resume state is that of the SDK's harness, so a thread can go on with either.
 */
export function createCodexStreamingHarness(cwd: string, home: string, { apiKey }: { readonly apiKey?: string } = {}): AgentHarness {
  let sessions = 0;
  let current: CodexAppServer | undefined;

  const pool: CodexServerPool = {
    async connect() {
      if (current === undefined) {
        const started = new CodexAppServer({
          home,
          config: CONFIG,
          apiKey,
          onExit: () => {
            if (current === started) {
              current = undefined;
            }
          }
        });
        current = started;
      }
      const server = current;
      await server.ready;
      return server;
    },
    leave() {
      sessions -= 1;
      if (sessions === 0) {
        current?.close();
        current = undefined;
      }
    }
  };

  return {
    id: 'codex',
    start({ resumeFrom }) {
      sessions += 1;
      const resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
      return new CodexStreamingSession(pool, cwd, resumed);
    }
  };
}
