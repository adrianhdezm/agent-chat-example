import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CodexHarness } from '../../../../../src/harness/adapters/codex/codex-harness.ts';
import type { AgentProfile, HarnessEvent, ResumeState } from '../../../../../src/harness/harness.interface.ts';

const FAKE_CODEX = fileURLToPath(import.meta.resolve('@cortex/codex-agent/fake-codex'));

const profile: AgentProfile = { model: 'gpt-6.1-sol', effort: null, instructions: 'Be brief.', skills: [], mcpServers: [] };
const notes = [
  { id: 'id-of-release-notes', version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const }
];
const docs = [{ id: 'id-of-docs', version: 1, name: 'docs', description: 'Writes the docs.', invocableBy: 'anyone' as const }];

interface LogEntry {
  method?: string;
  params: Record<string, unknown>;
}

// Through the harness and `@cortex/codex-agent`, against its fake `codex app-server`: what a session does with the skills of its agent.
describe('codex-session', () => {
  let folder: string;
  let home: string;
  let log: string;
  const requests = (method: string) =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as LogEntry)
      .filter((entry) => entry.method === method);

  /** Says something in a session with these skills, which continues what the one before left: what this one leaves. */
  const turn = async (content: string, skills: AgentProfile['skills'], resumeFrom?: ResumeState): Promise<ResumeState | undefined> => {
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile: { ...profile, skills },
      skillsFolder: skills.length === 0 ? undefined : '/skills/a/cortex',
      resumeFrom
    });
    const events: HarnessEvent[] = [];
    void (async () => {
      for await (const event of session.events) {
        events.push(event);
      }
    })();
    session.prompt(content);
    await vi.waitFor(() => {
      expect(events.some(({ type }) => type === 'turn_ended')).toBe(true);
    });
    await session.close();
    return events.findLast((event) => event.type === 'session_resumable')?.state;
  };

  beforeEach(() => {
    folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-session-test-')));
    home = path.join(folder, 'codex-home');
    log = path.join(folder, 'runs.jsonl');
    vi.stubEnv('FAKE_CODEX_LOG', log);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  it('gives Codex the skill a message calls beside the message, and the folder of the skills first', async () => {
    await turn('Please use /release-notes, not /deploy', notes);

    expect(requests('skills/extraRoots/set')[0]?.params).toEqual({ extraRoots: ['/skills/a/cortex/skills'] });
    expect(requests('turn/start')[0]?.params).toMatchObject({
      input: [
        { type: 'text', text: 'Please use /release-notes, not /deploy' },
        { type: 'skill', name: 'release-notes', path: '/skills/a/cortex/skills/release-notes/SKILL.md' }
      ]
    });
  });

  it('leaves a skill no message can call as it was typed, and tells the thread of it all the same', async () => {
    const style = { id: 'id-of-style', version: 1, name: 'style', description: 'How to write.', invocableBy: 'agent' as const };

    await turn('/style and /release-notes', [...notes, style]);

    expect(requests('turn/start')[0]?.params).toMatchObject({
      input: [
        { type: 'text', text: '/style and /release-notes' },
        { type: 'skill', name: 'release-notes' }
      ]
    });
    expect(JSON.stringify(requests('turn/start')[0]?.params)).not.toContain('"name":"style"');
    expect(JSON.stringify(requests('thread/inject_items')[0]?.params)).toContain('- style: How to write.');
  });

  it('gives Codex a skill only the user can start when a message calls it, and does not tell the thread of it', async () => {
    await turn('/deploy it', [
      { id: 'id-of-deploy', version: 1, name: 'deploy', description: 'Puts it live.', invocableBy: 'user' as const }
    ]);

    expect(requests('turn/start')[0]?.params).toMatchObject({ input: [{ type: 'text' }, { type: 'skill', name: 'deploy' }] });
    expect(requests('thread/inject_items')).toEqual([]);
  });

  it('gives Codex a message with a slash as it was typed, and tells its thread nothing of skills, for an agent without any', async () => {
    await turn('/release-notes for v2', []);

    expect(requests('skills/extraRoots/set')).toEqual([]);
    expect(requests('thread/inject_items')).toEqual([]);
    expect(requests('turn/start')[0]?.params).toEqual(
      expect.objectContaining({ input: [{ type: 'text', text: '/release-notes for v2', text_elements: [] }] })
    );
  });

  it('tells a thread of its skills as it starts, and again when it is continued only once they are others, or none', async () => {
    /** What each thread was told so far: the first skill of a list, or that there are none. */
    const told = () =>
      requests('thread/inject_items').map(({ params }) => /- [a-z-]+: |You have no skills now/.exec(JSON.stringify(params.items))?.[0]);

    const first = await turn('hi', notes);
    expect(told()).toEqual(['- release-notes: ']);
    const second = await turn('hi', notes, first);
    expect(told()).toEqual(['- release-notes: ']);
    const third = await turn('hi', docs, second);
    expect(told()).toEqual(['- release-notes: ', '- docs: ']);
    const fourth = await turn('hi', [], third);
    expect(told()).toEqual(['- release-notes: ', '- docs: ', 'You have no skills now']);
    await turn('hi', [], fourth);

    expect(told()).toHaveLength(3);
    expect(requests('thread/inject_items')[0]?.params).toMatchObject({ items: [{ type: 'message', role: 'developer' }] });
  });
});
