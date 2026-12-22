import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { beforeEach, describe, expect, it } from 'vitest';

import { BackgroundTasks } from '../../../../../src/harness/adapters/claude/background-tasks.ts';

const turnStarts = { type: 'system', subtype: 'init' } as SDKMessage;
const nowRunning = (...ids: string[]) =>
  ({ type: 'system', subtype: 'background_tasks_changed', tasks: ids.map((id) => ({ task_id: id })) }) as SDKMessage;

describe('background-tasks', () => {
  let tasks: BackgroundTasks;

  beforeEach(() => {
    tasks = new BackgroundTasks();
    tasks.observe(turnStarts);
  });

  it('gives what the turn left running, without what has ended', () => {
    tasks.observe(nowRunning('first', 'second'));
    tasks.observe(nowRunning('second'));

    expect(tasks.ofTurn()).toEqual(['second']);
  });

  it('leaves out what an earlier turn left running', () => {
    tasks.observe(nowRunning('earlier'));
    tasks.observe(turnStarts);
    tasks.observe(nowRunning('earlier', 'now'));

    expect(tasks.ofTurn()).toEqual(['now']);
  });
});
