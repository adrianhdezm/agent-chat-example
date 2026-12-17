import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';

import { claudeOptionsIn } from '../../../src/helpers/claude-options.helper.ts';

const place = { cwd: '/app/data/workspace', files: '/app/data/workspace', variables: { JIRA_PROJECT: 'ABC' }, websites: ['github.com'] };
const profile = { model: null, instructions: 'Be brief.', canWrite: true };
const options = claudeOptionsIn(place, ['/app/.env'], profile);

describe('claude-options.helper', () => {
  it('runs every command in the sandbox, without the keys', () => {
    expect(options.sandbox).toMatchObject({ enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false });
    expect(options.sandbox?.credentials?.envVars).toEqual(
      ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'].map((name) => ({ name, mode: 'deny' }))
    );
  });

  it('lets the commands reach only the websites, and not this server, which runs scripts in no sandbox', () => {
    expect(options.sandbox?.network).toMatchObject({ allowedDomains: ['github.com'], strictAllowlist: true, allowLocalBinding: false });
  });

  it('gives the commands the variables of the environment, and what npm and Node need in a sandbox', () => {
    expect(options.env).toMatchObject({ JIRA_PROJECT: 'ABC', NODE_USE_ENV_PROXY: '1' });
    expect(options.env?.npm_config_cache).toContain(tmpdir());
  });

  it('lets the file tools write only in the workspace', () => {
    expect(options.permissionMode).toBe('dontAsk');
    expect(options.allowedTools?.filter((rule) => /^(Write|Edit)/.test(rule))).toEqual(['Edit(//app/data/workspace/**)']);
  });

  it('gives an agent that cannot change files no tool that does, and a folder of its own for its commands', () => {
    const readOnly = claudeOptionsIn({ ...place, cwd: '/app/data/notes/1' }, [], { ...profile, canWrite: false });

    expect(readOnly.cwd).toBe('/app/data/notes/1');
    expect(readOnly.tools).not.toContain('Write');
    expect(readOnly.tools).not.toContain('Edit');
    expect(readOnly.allowedTools?.filter((rule) => /^(Write|Edit)/.test(rule))).toEqual([]);
    expect(readOnly.tools).toContain('Bash');
  });

  it('keeps private files from the file tools and from commands', () => {
    expect(options.disallowedTools).toEqual(['Read(//app/.env)', 'Read(//app/.env/**)']);
    expect(options.sandbox?.filesystem?.denyRead).toEqual(['/app/.env']);
  });
});
