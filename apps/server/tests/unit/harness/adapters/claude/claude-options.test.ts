import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';

import { claudeOptionsIn } from '../../../../../src/harness/adapters/claude/claude-options.ts';

const cwd = '/app/data/workspace/a';
const privatePaths = ['/app/.env'];
const profile = { model: null, instructions: 'Be brief.' };
const options = claudeOptionsIn(cwd, { privatePaths }, profile);

describe('claude-options', () => {
  it.each([
    ['the one the agent names', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-6'],
    ['the default it is given, for an agent that names none', null, 'claude-sonnet-5-6', 'claude-sonnet-5-6'],
    ['its own, without either', null, undefined, 'claude-opus-5-5']
  ] as const)('runs on a model: %s', (_case, model, defaultModel, expected) => {
    expect(claudeOptionsIn(cwd, { privatePaths, defaultModel }, { ...profile, model }).model).toBe(expected);
  });

  it('runs every command in the sandbox, without the keys', () => {
    expect(options.sandbox).toMatchObject({ enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false });
    expect(options.sandbox?.credentials?.envVars).toEqual(
      ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'].map((name) => ({ name, mode: 'deny' }))
    );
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
});
