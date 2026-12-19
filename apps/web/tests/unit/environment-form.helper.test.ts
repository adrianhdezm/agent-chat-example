import { describe, expect, it } from 'vitest';

import { fieldsOf, readFields } from '~/helpers/environment-form.helper';

const variable = { name: 'JIRA_PROJECT', value: 'ABC', description: 'Where our tickets are' };
const fields = {
  name: ' Web shop ',
  description: ' The shop. ',
  variables: [variable],
  repositories: [],
  setupScript: '',
  allowedWebsites: []
};

describe('environment-form.helper', () => {
  it('reads the environment, trimmed', () => {
    expect(readFields(fields)).toEqual({
      name: 'Web shop',
      description: 'The shop.',
      variables: [variable],
      repositories: [],
      setupScript: '',
      allowedWebsites: []
    });
  });

  it.each([
    ['no name', fieldsOf(), 'Give the environment a name of up to 50 characters.'],
    [
      'a name programs use',
      { ...fields, variables: [variable, { ...variable, name: 'PATH' }] },
      'PATH: This name is used by programs. Pick another one.'
    ],
    [
      'a variable without a name',
      { ...fields, variables: [{ ...variable, name: ' ' }] },
      'Variable 1: A variable is named with capitals, digits and _, as JIRA_PROJECT.'
    ],
    [
      'a token',
      { ...fields, variables: [{ ...variable, value: 'ghp_abc' }] },
      'JIRA_PROJECT: This looks like a token. Keep secrets out: an agent can print any variable.'
    ],
    ['two variables of one name', { ...fields, variables: [variable, variable] }, 'Two variables have the same name.']
  ])('says what is wrong with %s', (_case, wrong, message) => {
    expect(readFields(wrong)).toBe(message);
  });
});
