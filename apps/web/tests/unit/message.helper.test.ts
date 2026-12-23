import { describe, expect, it } from 'vitest';

import { formatSentAt } from '~/helpers/message.helper';

describe('message.helper', () => {
  // Both in local time, as the reader sees them.
  const now = new Date(2026, 11, 23, 15, 30);

  it.each([
    ['today, by its time', new Date(2026, 11, 23, 9, 5), '9:05 AM'],
    ['on another day of this year, by its day', new Date(2026, 10, 9, 9, 5), 'Nov 9'],
    ['on the same day of another month, by its day', new Date(2026, 10, 23, 9, 5), 'Nov 23'],
    ['in another year, by its day and its year', new Date(2025, 11, 23, 9, 5), 'Dec 23, 2025']
  ])('says when a message was said %s', (_case, sent, text) => {
    expect(formatSentAt(sent.toISOString(), now)).toBe(text);
  });
});
