import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadWindow } from '~/components/thread-window';
import type { OpenConversation } from '~/contexts/conversation-context';
import { type Conversation, noConversation } from '~/lib/conversation';

import { StubContexts } from '../utils/stub-contexts';

const base = { threadId: 'a', timestamp: '2026-01-01T00:00:00Z' };
const conversation: Conversation = {
  ...noConversation,
  threadId: 'a',
  messages: [
    { ...base, id: '1', role: 'user', content: 'list files' },
    { ...base, id: '2', role: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' }, status: 'done', output: 'a.txt' }
  ]
};

function Screen(open: Partial<OpenConversation>) {
  return (
    <StubContexts open={{ conversation, ...open }}>
      <ThreadWindow />
    </StubContexts>
  );
}

describe('thread-window', () => {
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

  it('starts a new line with Shift+Enter', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('one');
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}two');

    // Assert
    expect(send).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(send).toHaveBeenCalledExactlyOnceWith('one\ntwo');
  });

  it('keeps the draft while the agent is working', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen conversation={{ ...conversation, isRunning: true }} send={send} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    await userEvent.keyboard('{Enter}');

    // Assert
    await expect.element(page.getByText('Thinking...', { exact: false })).toBeVisible();
    await expect.element(input).toHaveValue('next');
    expect(send).not.toHaveBeenCalled();
  });

  it('opens a tool call to its output', async () => {
    await render(<Screen />);
    expect(page.getByText('a.txt').query()).toBeNull();

    await page.getByRole('button', { name: 'Ran ls' }).click();

    await expect.element(page.getByText('a.txt')).toBeVisible();
  });

  it('says the agent is thinking only while it is not writing', async () => {
    // Arrange
    const writing: Conversation = {
      ...conversation,
      messages: [...conversation.messages, { ...base, id: '3', role: 'assistant', content: 'There is' }],
      isRunning: true,
      writingId: '3'
    };

    // Act
    const screen = await render(<Screen conversation={writing} />);

    // Assert
    await expect.element(page.getByText('There is')).toBeVisible();
    expect(page.getByText('Thinking...').query()).toBeNull();
    await screen.rerender(<Screen conversation={{ ...writing, writingId: null }} />);
    await expect.element(page.getByText('Thinking...')).toBeVisible();
  });

  it('offers Stop in place of Send while the agent replies', async () => {
    // Arrange
    const stop = vi.fn();
    await render(<Screen conversation={{ ...conversation, isRunning: true }} stop={stop} />);
    expect(page.getByRole('button', { name: 'Send' }).query()).toBeNull();

    // Act
    await page.getByRole('button', { name: 'Stop' }).click();

    // Assert
    expect(stop).toHaveBeenCalledOnce();
  });

  it('offers Stop beside Send while only a background command runs', async () => {
    const messages = conversation.messages.map((message) =>
      message.role === 'tool_use' ? { ...message, status: 'running' as const, output: null } : message
    );

    await render(<Screen conversation={{ ...conversation, messages }} />);

    await expect.element(page.getByRole('button', { name: 'Running ls' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeEnabled();
    await expect.element(page.getByRole('button', { name: 'Send' })).toBeVisible();
  });

  it('announces why the agent stopped', async () => {
    await render(<Screen conversation={{ ...conversation, error: 'No credit' }} />);

    await expect.element(page.getByRole('alert')).toHaveTextContent('No credit');
  });
});
