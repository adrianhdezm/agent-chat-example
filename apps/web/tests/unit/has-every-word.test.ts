import { expect, it } from 'vitest';

import { hasEveryWord } from '~/lib/has-every-word';

it.each([
  ['a part of a word, in any case', 'PLAN', true],
  ['words in another order', ' webshop  release', true],
  ['one word that is not there', 'release garden', false],
  ['nothing', '  ', true]
])('finds a text by %s', (_case, search, expected) => {
  expect(hasEveryWord('Release plans Webshop', search)).toBe(expected);
});
