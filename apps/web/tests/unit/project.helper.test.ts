import { describe, expect, it } from 'vitest';

import { describeLoss } from '~/helpers/project.helper';

describe('project.helper', () => {
  it.each([
    [0, '“Webshop” has no threads. It will be gone for good.'],
    [1, '“Webshop” and its 1 thread, all that was said in it and the files its agent made will be gone for good.'],
    [3, '“Webshop” and its 3 threads, all that was said in them and the files their agents made will be gone for good.'],
    [null, '“Webshop” and its threads, all that was said in them and the files their agents made will be gone for good.']
  ])('says what is lost with a project of %s threads', (threads, loss) => {
    expect(describeLoss({ name: 'Webshop' }, threads)).toBe(loss);
  });
});
