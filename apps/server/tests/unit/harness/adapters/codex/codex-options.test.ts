import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { codexOptionsIn } from '../../../../../src/harness/adapters/codex/codex-options.ts';
import type { AgentProfile } from '../../../../../src/harness/harness.interface.ts';

const profile: AgentProfile = { model: 'gpt-6.1-sol', effort: null, instructions: 'Be brief.', skills: [], mcpServers: [] };
const optionsOf = (changes: Partial<Parameters<typeof codexOptionsIn>[2]>, skillsFolder?: string) =>
  codexOptionsIn({ cwd: '/app/data/workspace/a', skillsFolder }, { home: '/app/data/codex' }, { ...profile, ...changes });

describe('codex-options', () => {
  it.each([
    ['the one the agent asks for', 'gpt-6.2-sol', 'max', 'max'],
    ['the model’s own when the agent asks for none', 'gpt-6-sol', null, 'medium']
  ] as const)('asks its model for an effort, as a setting of the session: %s', (_case, model, effort, expected) => {
    expect(optionsOf({ model, effort }).config).toMatchObject({ model_reasoning_effort: expected });
  });

  it('names the variable that has the pass for its MCP servers, and has every tool of theirs run unasked', () => {
    // Arrange
    const mcp = { pass: 'the-pass', servers: [{ name: 'git-hub', url: 'http://127.0.0.1:3001/mcp/a' }] };

    // Act
    const { env, ...onCommandLine } = codexOptionsIn({ cwd: '/app/data/workspace/a', mcp }, { home: '/app/data/codex' }, profile);

    // Assert
    expect(onCommandLine.config).toMatchObject({
      mcp_servers: {
        'git-hub': { url: 'http://127.0.0.1:3001/mcp/a', bearer_token_env_var: 'CORTEX_MCP_PASS', default_tools_approval_mode: 'approve' }
      }
    });
    expect(JSON.stringify(onCommandLine)).not.toContain('the-pass');
    expect(env?.CORTEX_MCP_PASS).toBe('the-pass');
    expect(optionsOf({}).config).not.toHaveProperty('mcp_servers');
  });

  it('gives Codex no folder of skills for an agent without any', () => {
    expect(optionsOf({})).not.toHaveProperty('skillRoots');
    expect(optionsOf({}, '/app/skills/a/cortex')).not.toHaveProperty('skillRoots');
  });

  it('gives Codex the folder of the skills, and leaves the agent’s instructions as they are: its thread is told of the skills apart', () => {
    const skills = [
      { id: 'id-of-release-notes', version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const }
    ];

    const { skillRoots, developerInstructions } = optionsOf({ skills }, '/app/skills/a/cortex');

    expect(skillRoots).toEqual(['/app/skills/a/cortex/skills']);
    expect(developerInstructions).toBe('Be brief.');
  });

  it('gives Codex the folder of the skills by where it really is, when a link leads there', () => {
    // Arrange
    const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-options-test-')));
    mkdirSync(path.join(folder, 'real', 'skills'), { recursive: true });
    symlinkSync(path.join(folder, 'real'), path.join(folder, 'link'));
    const skills = [
      { id: 'id-of-release-notes', version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const }
    ];

    // Act
    const { skillRoots } = optionsOf({ skills }, path.join(folder, 'link'));

    // Assert
    expect(skillRoots).toEqual([path.join(folder, 'real', 'skills')]);
    rmSync(folder, { recursive: true, force: true });
  });

  it('keeps from Codex what is private by where it really is, when a link leads there, and as it is when it is not there', () => {
    const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-options-test-')));
    mkdirSync(path.join(folder, 'real'));
    symlinkSync(path.join(folder, 'real'), path.join(folder, 'link'));

    const { permissions } = codexOptionsIn(
      { cwd: '/app/data/workspace/a' },
      { home: '/app/data/codex', privatePaths: [path.join(folder, 'link'), '/not/there'] },
      profile
    );

    expect(permissions).toEqual({ privatePaths: [path.join(folder, 'real'), '/not/there'] });
    rmSync(folder, { recursive: true, force: true });
  });

  it('leaves Codex’s own list of skills off, with or without skills, so that the machine’s are not told of', () => {
    const skills = [
      { id: 'id-of-release-notes', version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const }
    ];

    expect(optionsOf({}).config).toMatchObject({ skills: { include_instructions: false } });
    expect(optionsOf({ skills }, '/app/skills/a/cortex').config).toMatchObject({ skills: { include_instructions: false } });
  });
});
