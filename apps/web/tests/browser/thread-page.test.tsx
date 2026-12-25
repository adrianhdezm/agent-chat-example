import { useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { type Harnesses, MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { ThreadPage } from '~/pages/thread.page';
import { type OpenThreadState, noOpenThread } from '~/state/open-thread/open-thread.reducer';

import { PageFrame } from '../utils/page-frame';
import { harnessesWith, threadOf } from '../utils/stub-api';
import type { OpenThreadStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const thread: OpenThreadState = {
  ...noOpenThread,
  threadId: 'a',
  entries: [
    { role: 'user', content: 'list files' },
    { role: 'tool_use', toolUseId: 't1', toolName: 'bash', toolInput: { command: 'ls', description: 'List the files' }, status: 'done' }
  ]
};

const read = { role: 'tool_use', toolUseId: 't2', toolName: 'read', toolInput: { file_path: 'a.ts' }, status: 'done' } as const;

function Screen(open: Partial<OpenThreadStub>) {
  return (
    <StubContexts open={{ ...thread, ...open }}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

describe('thread-page', () => {
  it('sends the trimmed draft with Enter and clears it', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('  hello ');
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith('hello');
    await expect.element(input).toHaveValue('');
  });

  it('has the draft of each thread back when the thread is opened again, until it is sent', async () => {
    // Arrange
    const screen = await render(<Screen />);
    const input = page.getByRole('textbox', { name: 'Message' });
    await input.fill('half a thought');

    // Act and assert
    await screen.rerender(<Screen threadId="b" />);
    await expect.element(input).toHaveValue('');
    await input.fill('another');
    await screen.rerender(<Screen threadId="a" />);
    await expect.element(input).toHaveValue('half a thought');

    await userEvent.keyboard('!{Enter}');
    await screen.unmount();
    await render(<Screen threadId="a" />);
    await expect.element(input).toHaveValue('');
  });

  it('does not dim the message box for an agent that can no longer change', async () => {
    // Arrange
    const opened = threadOf(1, 'Plans');

    // Act
    await render(
      <StubContexts threads={{ threads: [opened] }} open={{ ...thread, threadId: opened.id }}>
        <PageFrame>
          <ThreadPage />
        </PageFrame>
      </StubContexts>
    );

    // Assert
    await expect.element(page.getByRole('button', { name: 'Agent: Claude' })).toBeVisible();
    const box = page.getByRole('textbox', { name: 'Message' }).element().closest('[data-slot=input-group]');
    expect(box && getComputedStyle(box).opacity).toBe('1');
  });

  it('sends nothing to an agent that is not set up, says why, and keeps the draft', async () => {
    // Arrange
    const send = vi.fn();
    const opened = threadOf(1, 'Plans');
    const screen = (harnesses: Harnesses) => (
      <StubContexts threads={{ threads: [opened] }} open={{ ...thread, threadId: opened.id, send }} agents={{ harnesses }}>
        <PageFrame>
          <ThreadPage />
        </PageFrame>
      </StubContexts>
    );
    const { rerender } = await render(screen(harnessesWith('refused', 'ready')));
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act and assert
    await input.fill('hello');
    await userEvent.keyboard('{Enter}');
    expect(send).not.toHaveBeenCalled();
    await expect.element(input).toHaveAccessibleDescription(/The login of Claude was refused/);
    await expect.element(page.getByRole('link', { name: 'Set up Claude' })).toBeVisible();

    await rerender(screen(harnessesWith('ready', 'ready')));
    await input.click();
    await userEvent.keyboard('{Enter}');
    expect(send).toHaveBeenCalledExactlyOnceWith('hello');
  });

  it('opens on how to set up an agent while there is none, and on the welcome once there is', async () => {
    const screen = (harnesses: Harnesses) => (
      <StubContexts agents={{ harnesses }}>
        <PageFrame>
          <ThreadPage />
        </PageFrame>
      </StubContexts>
    );
    const { rerender } = await render(screen(harnessesWith('not_set_up', 'not_set_up')));
    await expect.element(page.getByRole('region', { name: 'Claude' })).toBeVisible();
    await expect.element(page.getByRole('region', { name: 'Codex' })).toBeInTheDocument();

    await rerender(screen(harnessesWith('not_set_up', 'ready')));

    await expect.element(page.getByRole('heading', { name: 'Welcome to Cortex' })).toBeVisible();
    expect(page.getByRole('region', { name: 'Codex' }).elements()).toHaveLength(0);
  });

  it('starts a new line with Shift+Enter', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('one');
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}two');

    // Assert
    await expect.element(input).toHaveValue('one\ntwo');
    expect(send).not.toHaveBeenCalled();
  });

  it('takes no message while it is opening', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} status="opening" />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).not.toHaveBeenCalled();
    await expect.element(input).toHaveValue('next');
  });

  it.each(['sending', 'working', 'stopping'] as const)('takes another message while it is %s, with Enter or the button', async (status) => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} status={status} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    await userEvent.keyboard('{Enter}');
    await input.fill('and then');
    await page.getByRole('button', { name: 'Send' }).click();

    // Assert
    expect(send.mock.calls).toEqual([['next'], ['and then']]);
    await expect.element(input).toHaveValue('');
  });

  it('offers only to stop while the agent works and there is no draft', async () => {
    await render(<Screen status="working" />);

    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Send' }).query()).toBeNull();
  });

  it('offers to stop beside sending while the agent works once there is a draft, and only to stop again without one', async () => {
    // Arrange
    await render(<Screen status="working" />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    const withDraft = {
      send: page.getByRole('button', { name: 'Send' }).query() !== null,
      stop: page.getByRole('button', { name: 'Stop' }).query() !== null
    };
    await input.fill('');

    // Assert
    expect(withDraft).toEqual({ send: true, stop: true });
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Send' }).query()).toBeNull();
  });

  it('stops the agent with the button or Escape, also when there is a draft, which it keeps', async () => {
    // Arrange
    const stop = vi.fn();
    await render(<Screen stop={stop} status="working" />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await page.getByRole('button', { name: 'Stop' }).click();
    await input.fill('next');
    await userEvent.keyboard('{Escape}');
    await page.getByRole('button', { name: 'Stop' }).click();

    // Assert
    expect(stop).toHaveBeenCalledTimes(3);
    await expect.element(input).toHaveValue('next');
  });

  it('asks only once, also when there is a draft', async () => {
    await render(<Screen status="stopping" />);
    const stop = page.getByRole('button', { name: 'Stop' });

    await expect.element(stop).toBeDisabled();
    await page.getByRole('textbox', { name: 'Message' }).fill('next');

    await expect.element(stop).toBeDisabled();
    await expect.element(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('does not stop the agent with the second click of a double one on Send', async () => {
    // Arrange
    const stop = vi.fn();
    function Sending() {
      const [status, send] = useReducer((): 'working' => 'working', 'idle');
      return <Screen status={status} send={send} stop={stop} />;
    }
    await render(<Sending />);
    await page.getByRole('textbox', { name: 'Message' }).fill('hello');

    // Act
    await page.getByRole('button', { name: 'Send' }).dblClick();

    // Assert
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    expect(stop).not.toHaveBeenCalled();
  });

  it('does not stop the agent with the second click of a double one on Send while it works', async () => {
    // Arrange
    const stop = vi.fn();
    const send = vi.fn();
    await render(<Screen status="working" send={send} stop={stop} />);
    await page.getByRole('textbox', { name: 'Message' }).fill('next');

    // Act
    await page.getByRole('button', { name: 'Send' }).dblClick();

    // Assert
    expect(send).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
  });

  it('does not offer to send a blank draft', async () => {
    await render(<Screen />);

    await page.getByRole('textbox', { name: 'Message' }).fill('   ');

    await expect.element(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('keeps a draft that is too long to send, and says so', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);
    const input = page.getByRole('textbox', { name: 'Message' });
    const draft = 'x'.repeat(MAX_MESSAGE_LENGTH + 1);

    // Act
    await input.fill(draft);
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).not.toHaveBeenCalled();
    await expect.element(input).toHaveValue(draft);
    await expect.element(input).toBeInvalid();
    await expect.element(page.getByRole('alert')).toHaveTextContent('Too long to send. The limit is 100,000 characters.');
    await expect.element(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('sends a draft that is just as long as a message may be, without the space around it', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);
    const content = 'x'.repeat(MAX_MESSAGE_LENGTH);

    // Act
    await page.getByRole('textbox', { name: 'Message' }).fill(` ${content}\n`);
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith(content);
  });

  it('keeps the cursor and the draft while disconnected, and sends nothing until it is back', async () => {
    // Arrange
    const send = vi.fn();
    const input = page.getByRole('textbox', { name: 'Message' });
    const screen = await render(<Screen send={send} />);
    await userEvent.keyboard('one');

    // Act
    await screen.rerender(<Screen send={send} isConnected={false} />);
    await expect.element(input).toHaveAttribute('placeholder', 'Connecting...');
    await userEvent.keyboard(' two{Enter}');

    // Assert
    await expect.element(page.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
    await screen.rerender(<Screen send={send} />);
    await expect.element(input).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(send).toHaveBeenCalledExactlyOnceWith('one two');
  });

  it('opens a tool call to its whole input', async () => {
    await render(<Screen />);
    expect(page.getByText('List the files', { exact: false }).query()).toBeNull();

    await page.getByRole('button', { name: 'Bash ls' }).click();

    await expect.element(page.getByText('List the files', { exact: false })).toBeVisible();
  });

  it('sums up tools used one after the other, and opens to each of them', async () => {
    // Arrange
    await render(<Screen entries={[...thread.entries, read, read]} />);

    // Act
    await page.getByRole('button', { name: '3 tool calls Bash, Read ×2' }).click();

    // Assert
    await expect.element(page.getByRole('button', { name: 'Bash ls' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Read a.ts' }).elements()).toHaveLength(2);
  });

  it('shows the tool the agent is on while it works', async () => {
    await render(<Screen status="working" />);

    await expect.element(page.getByRole('button', { name: 'Bash ls' })).toBeVisible();
    expect(page.getByText('Thinking...').query()).toBeNull();
  });

  it.each([
    ['a question', thread.entries.slice(0, 1)],
    ['a tool call', thread.entries]
  ])('says what trouble the agent has after %s, while it works', async (_case, entries) => {
    await render(<Screen status="working" entries={entries} trouble="Reconnecting... 1/5" />);

    await expect.element(page.getByText('Reconnecting... 1/5')).toBeVisible();
    expect(page.getByText('Thinking...').query()).toBeNull();
  });

  it('does not call a thread empty before its messages are in', async () => {
    await render(<Screen entries={[]} status="opening" />);

    await expect.element(page.getByText('Opening the thread')).toBeInTheDocument();
    expect(page.getByText('Ask the Agent a question...').query()).toBeNull();
  });

  it('marks a tool call that failed', async () => {
    await render(<Screen entries={[{ ...read, status: 'failed' }]} />);

    await expect.element(page.getByRole('button', { name: 'Read a.ts (failed)' })).toBeVisible();
  });

  it('says how many tool calls failed once the agent is done with them', async () => {
    await render(<Screen entries={[...thread.entries, { ...read, status: 'failed' }]} />);

    await expect.element(page.getByRole('button', { name: '2 tool calls Bash, Read 1 failed' })).toBeVisible();
  });

  it('shows a reply as it is written, with no copy button yet', async () => {
    await render(
      <Screen
        entries={[
          { role: 'user', content: 'list files' },
          { role: 'assistant', content: 'As far', isPartial: true }
        ]}
        status="working"
      />
    );

    await expect.element(page.getByText('As far')).toBeVisible();
    expect(page.getByText('Thinking...').query()).toBeNull();
    expect(page.getByRole('button', { name: 'Copy message' }).query()).toBeNull();
  });

  it('marks where the agent was stopped, and what the turn took', async () => {
    await render(
      <Screen
        entries={[
          ...thread.entries,
          {
            role: 'turn_ended',
            outcome: 'stopped',
            durationMs: 4200,
            inputTokens: 1200,
            cachedInputTokens: 900,
            cacheWriteInputTokens: 200,
            outputTokens: 30
          }
        ]}
      />
    );

    await expect.element(page.getByText('Stopped')).toBeVisible();
    await expect.element(page.getByText('4.2s · 1.2K tokens in (900 cached), 30 out')).toBeVisible();
  });

  it('shows what a finished turn took under its answer', async () => {
    const answer = { role: 'assistant', content: 'None here.' } as const;

    await render(
      <Screen
        entries={[
          ...thread.entries,
          answer,
          {
            role: 'turn_ended',
            outcome: 'completed',
            durationMs: 4200,
            inputTokens: 1200,
            cachedInputTokens: 900,
            cacheWriteInputTokens: 200,
            outputTokens: 30
          }
        ]}
      />
    );

    await expect.element(page.getByText('4.2s · 1.2K tokens in (900 cached), 30 out')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Copy message' })).toBeVisible();
    expect(page.getByText('Done', { exact: true }).query()).toBeNull();
  });

  it('shows the tokens of the whole thread under its title, once it has any', async () => {
    const usage = { inputTokens: 52_700, cachedInputTokens: 9_700, cacheWriteInputTokens: 0, outputTokens: 161 };
    const withUsage = (used: typeof usage) => (
      <StubContexts threads={{ threads: [{ ...threadOf(1, 'Plans'), usage: used }] }} open={{ threadId: threadOf(1, '').id }}>
        <PageFrame>
          <ThreadPage />
        </PageFrame>
      </StubContexts>
    );
    const screen = await render(withUsage({ inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 }));
    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
    expect(page.getByText('Total:', { exact: false }).query()).toBeNull();

    await screen.rerender(withUsage(usage));

    await expect.element(page.getByText('Total: 52.7K tokens in (9.7K cached), 161 out')).toBeVisible();
  });

  describe('with a message taken out of the queue to be edited', () => {
    const editedMessage = { content: 'And the plan?', commandId: crypto.randomUUID() };

    it('edits it in the message box, and has the draft back once it is sent', async () => {
      // Arrange
      const send = vi.fn();
      const screen = await render(<Screen send={send} status="working" />);
      const input = page.getByRole('textbox', { name: 'Message' });
      await input.fill('my draft');

      // Act
      await screen.rerender(<Screen send={send} status="working" editedMessage={editedMessage} />);
      await expect.element(input).toHaveValue('And the plan?');
      await expect.element(input).toHaveAccessibleDescription(/Editing a queued message\. Your draft comes back once it is sent\./);
      await userEvent.keyboard(' And when?{Enter}');
      await screen.rerender(<Screen send={send} status="working" />);

      // Assert
      expect(send).toHaveBeenCalledExactlyOnceWith('And the plan? And when?');
      await expect.element(input).toHaveValue('my draft');
      expect(page.getByText('Editing a queued message', { exact: false }).query()).toBeNull();
    });

    it('says it again as it was when the edit is cancelled', async () => {
      // Arrange
      const send = vi.fn();
      await render(<Screen send={send} status="working" editedMessage={editedMessage} />);
      const input = page.getByRole('textbox', { name: 'Message' });
      await input.fill('Never mind');

      // Act
      await page.getByRole('button', { name: 'Cancel edit' }).click();

      // Assert
      expect(send).toHaveBeenCalledExactlyOnceWith('And the plan?');
      await expect.element(input).toHaveValue('');
    });

    it('keeps it while the server cannot be reached, which could not take it back', async () => {
      const send = vi.fn();
      await render(<Screen send={send} status="working" editedMessage={editedMessage} isConnected={false} />);

      await page.getByRole('button', { name: 'Cancel edit' }).click({ force: true });

      expect(send).not.toHaveBeenCalled();
      await expect.element(page.getByRole('textbox', { name: 'Message' })).toHaveValue('And the plan?');
    });
  });

  it('announces why the agent stopped', async () => {
    await render(<Screen error="No agent" />);

    await expect.element(page.getByRole('alert')).toHaveTextContent('No agent');
  });
});
