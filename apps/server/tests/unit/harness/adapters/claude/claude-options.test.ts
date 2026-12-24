import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';

import { claudeOptionsIn } from '../../../../../src/harness/adapters/claude/claude-options.ts';

const cwd = '/app/data/workspace/a';
const privatePaths = ['/app/.env'];
const profile = { model: null, effort: null, instructions: 'Be brief.', skills: [], mcpServers: [] };
const options = claudeOptionsIn({ cwd }, { privatePaths }, profile);

describe('claude-options', () => {
  it.each([
    ['the one the agent names', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-6'],
    ['the default it is given, for an agent that names none', null, 'claude-sonnet-5-6', 'claude-sonnet-5-6'],
    ['its own, without either', null, undefined, 'claude-opus-5-5']
  ] as const)('runs on a model: %s', (_case, model, defaultModel, expected) => {
    expect(claudeOptionsIn({ cwd }, { privatePaths, defaultModel }, { ...profile, model }).model).toBe(expected);
  });

  it.each([
    ['the one the agent asks for', 'claude-opus-5-6', 'max', 'max'],
    ['the model’s own when the agent asks for none', 'claude-opus-5', null, 'high'],
    ['that of the default model, for an agent that names no model', null, null, 'medium'],
    ['none for a model that takes none', 'claude-haiku-4-5', 'high', undefined]
  ] as const)('asks its model for an effort: %s', (_case, model, effort, expected) => {
    expect(claudeOptionsIn({ cwd }, { privatePaths }, { ...profile, model, effort }).effort).toBe(expected);
  });

  it('runs every command in the sandbox, without the keys', () => {
    expect(options.sandbox).toMatchObject({ enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false });
    expect(options.sandbox?.credentials?.envVars).toEqual(
      [
        'ANTHROPIC_API_KEY',
        'ANTHROPIC_AUTH_TOKEN',
        'OPENAI_API_KEY',
        'CODEX_API_KEY',
        'GH_TOKEN',
        'GITHUB_TOKEN',
        'GH_ENTERPRISE_TOKEN',
        'GITHUB_ENTERPRISE_TOKEN',
        'CORTEX_MCP_PASS'
      ].map((name) => ({ name, mode: 'deny' }))
    );
  });

  it('names the variable that has the pass for its MCP servers, and has every tool of theirs run unasked', () => {
    // Arrange
    const mcp = { pass: 'the-pass', servers: [{ name: 'git-hub', url: 'http://127.0.0.1:3001/mcp/a' }] };

    // Act
    const { env, ...onCommandLine } = claudeOptionsIn({ cwd, mcp }, { privatePaths }, profile);

    // Assert
    expect(onCommandLine.mcpServers).toEqual({
      'git-hub': {
        type: 'http',
        url: 'http://127.0.0.1:3001/mcp/a',
        headers: { Authorization: 'Bearer ${CORTEX_MCP_PASS}' },
        alwaysLoad: true
      }
    });
    expect(onCommandLine.allowedTools).toContain('mcp__git-hub');
    expect(JSON.stringify(onCommandLine)).not.toContain('the-pass');
    expect(env?.CORTEX_MCP_PASS).toBe('the-pass');
    expect(options.env).not.toHaveProperty('CORTEX_MCP_PASS');
  });

  it('gives the commands no network, and keeps them from this server', () => {
    expect(options.sandbox?.network).toMatchObject({ allowedDomains: [], strictAllowlist: true, allowLocalBinding: false });
  });

  it('gives the commands what npm needs in a sandbox', () => {
    expect(options.env?.npm_config_cache).toContain(tmpdir());
  });

  it('lets the file tools write only in the thread’s folder', () => {
    expect(options.permissionMode).toBe('dontAsk');
    expect(options.allowedTools?.filter((rule) => /^(Write|Edit)/.test(rule))).toEqual(['Edit(//app/data/workspace/a/**)']);
  });

  it('keeps private files from the file tools and from commands', () => {
    expect(options.disallowedTools).toEqual(['Read(//app/.env)', 'Read(//app/.env/**)']);
    expect(options.sandbox?.filesystem?.denyRead).toEqual(['/app/.env']);
  });

  it('has no skills, and no tool for them, for an agent without any, and says so: a session it continues may have had some', () => {
    expect(options.tools).not.toContain('Skill');
    expect(options).not.toHaveProperty('plugins');
    expect(options.skills).toEqual([]);
    expect(claudeOptionsIn({ cwd, skillsFolder: '/app/skills/a/cortex' }, { privatePaths }, profile)).not.toHaveProperty('plugins');
  });

  it('reads the skills of its agent from their folder, and takes up only those, by the name of the folder', () => {
    const skills = [
      {
        id: 'id-of-release-notes',
        version: 1,
        name: 'release-notes',
        description: 'Writes release notes.',
        invocableBy: 'anyone' as const
      },
      { id: 'id-of-code-review', version: 1, name: 'code-review', description: 'Reviews a diff.', invocableBy: 'anyone' as const }
    ];

    const withSkills = claudeOptionsIn({ cwd, skillsFolder: '/app/skills/a/cortex' }, { privatePaths }, { ...profile, skills });

    expect(withSkills.plugins).toEqual([{ type: 'local', path: '/app/skills/a/cortex' }]);
    expect(withSkills.skills).toEqual(['cortex:release-notes', 'cortex:code-review']);
    expect(withSkills.tools).toEqual([...(options.tools as string[]), 'Skill']);
    expect(withSkills.allowedTools).toEqual(options.allowedTools);
  });
});
