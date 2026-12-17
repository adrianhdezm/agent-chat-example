import { describe, expect, it } from 'vitest';

import { environmentChangesSchema, environmentVariableSchema, newEnvironmentSchema } from '../src/environment.ts';

const variable = { name: 'JIRA_PROJECT', value: 'ABC', description: 'Where our tickets are' };

const issueOf = (changes: Partial<typeof variable>) =>
  environmentVariableSchema.safeParse({ ...variable, ...changes }).error?.issues[0]?.message;

describe('environment', () => {
  it('takes references to tools, and needs only a name', () => {
    expect(environmentVariableSchema.parse(variable)).toEqual(variable);
    expect(issueOf({ name: 'GITHUB_PROJECT', value: 'https://github.com/users/me/projects/1', description: '' })).toBeUndefined();
    expect(newEnvironmentSchema.parse({ name: ' App ' })).toEqual({
      name: 'App',
      description: '',
      variables: [],
      repositories: [],
      setupScript: '',
      allowedWebsites: []
    });
    expect(environmentChangesSchema.parse({ isArchived: true })).toEqual({ isArchived: true });
  });

  it.each([
    'PATH',
    'HOME',
    'BASH_ENV',
    'HTTPS_PROXY',
    'GITHUB_TOKEN',
    'GIT_SSH_COMMAND',
    'NODE_OPTIONS',
    'DYLD_INSERT_LIBRARIES',
    'ANTHROPIC_API_KEY'
  ])('refuses the name %s, which programs use', (name) => {
    expect(issueOf({ name })).toBe('This name is used by programs. Pick another one.');
  });

  it.each(['jira', '1ST', 'A-B', 'A B', 'A=B', ''])('refuses the name "%s", which is none', (name) => {
    expect(issueOf({ name })).toMatch(/^A variable is named with capitals/);
  });

  it.each(['sk-ant-abc', 'ghp_abc', 'github_pat_abc', 'xoxb-1', 'eyJhbGciOi', '-----BEGIN KEY-----'])(
    'refuses %s, which looks like a token',
    (value) => {
      expect(issueOf({ value })).toMatch(/^This looks like a token/);
    }
  );

  it('takes a repository once, by its name or its address', () => {
    const read = (repositories: string[]) => newEnvironmentSchema.safeParse({ name: 'App', repositories });

    expect(read(['https://github.com/me/app', 'me/docs']).data?.repositories).toEqual(['me/app', 'me/docs']);
    expect(read(['https://github.com/me/app', 'ME/app']).success).toBe(false);
  });

  it('refuses a value of several lines, and two variables of one name', () => {
    expect(issueOf({ value: 'a\nb' })).toBe('A value is a single line.');
    expect(newEnvironmentSchema.safeParse({ name: 'App', variables: [variable, variable] }).success).toBe(false);
  });
});
