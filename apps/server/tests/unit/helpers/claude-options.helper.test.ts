import { describe, expect, it } from 'vitest';

import { claudeOptionsIn } from '../../../src/helpers/claude-options.helper.ts';

const options = claudeOptionsIn({ cwd: '/app/data/workspace', variables: { JIRA_PROJECT: 'ABC' } }, ['/app/.env'], {
  model: null,
  instructions: 'Be brief.'
});

describe('claude-options.helper', () => {
  it('runs every command in the sandbox, without the keys', () => {
    expect(options.sandbox).toMatchObject({ enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false });
    expect(options.sandbox?.credentials?.envVars).toEqual(
      ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'].map((name) => ({ name, mode: 'deny' }))
    );
  });

  it('gives the commands the variables of the environment', () => {
    expect(options.env).toMatchObject({ JIRA_PROJECT: 'ABC' });
  });

  it('lets the file tools write only in the workspace', () => {
    expect(options.permissionMode).toBe('dontAsk');
    expect(options.allowedTools?.filter((rule) => /^(Write|Edit)/.test(rule))).toEqual(['Edit(//app/data/workspace/**)']);
  });

  it('keeps private files from the file tools and from commands', () => {
    expect(options.disallowedTools).toEqual(['Read(//app/.env)', 'Read(//app/.env/**)']);
    expect(options.sandbox?.filesystem?.denyRead).toEqual(['/app/.env']);
  });
});
