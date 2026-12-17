import { describe, expect, it } from 'vitest';

import { WorkingCopyTurns } from '../../../src/real-time/working-copy-turns.ts';

/** Threads named for what they are, `w` for one that writes and `r` for one that only reads, and what each is told. */
function setUp() {
  const turns = new WorkingCopyTurns();
  const told: string[] = [];
  const request = (threadId: string) => ({
    threadId,
    canWrite: threadId.startsWith('w'),
    onStart: () => told.push(`${threadId} starts`),
    onWait: (ahead: readonly string[]) => told.push(`${threadId} waits for ${ahead.join(' ')}`)
  });
  return { told, ask: (threadId: string, copyId = 'copy') => turns.ask(copyId, request(threadId)), enter: turns, request };
}

describe('working-copy-turns', () => {
  it('lets one that writes in alone, and the others after it in the order they came', () => {
    const { ask, told } = setUp();

    const first = ask('w1');
    const second = ask('w2');
    const third = ask('w3');

    expect([first, second, third].map(({ isOn }) => isOn)).toEqual([true, false, false]);
    expect(second.ahead).toEqual(['w1']);
    expect(third.ahead).toEqual(['w1', 'w2']);
    first.leave();
    expect(told).toEqual(['w2 starts', 'w3 waits for w2']);
    second.leave();
    expect(third.isOn).toBe(true);
  });

  it('lets those that only read in together, and not past one that writes and came before', () => {
    const { ask, told } = setUp();

    const readers = [ask('r1'), ask('r2')];
    const writer = ask('w1');
    const late = ask('r3');

    expect(readers.every(({ isOn }) => isOn)).toBe(true);
    expect(writer.ahead).toEqual(['r1', 'r2']);
    expect(late.ahead).toEqual(['w1']);
    readers[0]?.leave();
    readers[1]?.leave();
    expect(told).toEqual(['w1 waits for r2', 'w1 starts']);
    writer.leave();
    expect(late.isOn).toBe(true);
  });

  it('gives up the place of one that leaves while it waits, once', () => {
    const { ask, told } = setUp();
    const first = ask('w1');
    const second = ask('w2');
    ask('w3');

    second.leave();
    second.leave();
    first.leave();

    expect(told).toEqual(['w3 waits for w1', 'w3 starts']);
  });

  it('has others wait for a turn that was begun unasked, which waits for nobody', () => {
    const { ask, enter, request, told } = setUp();
    const first = ask('w1');
    ask('w2');

    const unasked = enter.enter('copy', request('w3'));

    expect(unasked.isOn).toBe(true);
    first.leave();
    expect(told).toEqual(['w2 waits for w1 w3', 'w2 waits for w3']);
    unasked.leave();
    expect(told.at(-1)).toBe('w2 starts');
  });

  it('keeps no line between working copies', () => {
    const { ask } = setUp();

    expect([ask('w1', 'one'), ask('w2', 'two')].map(({ isOn }) => isOn)).toEqual([true, true]);
  });
});
