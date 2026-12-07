import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ChatWindow } from '~/components/chat-window';
import { type Conversation, noConversation } from '~/lib/conversation';

const base = { chatId: 'a', timestamp: '2026-01-01T00:00:00Z' };
const conversation: Conversation = {
  ...noConversation,
  chatId: 'a',
  messages: [
    { ...base, id: '1', role: 'user', content: 'list files' },
    { ...base, id: '2', role: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' }, status: 'done', output: 'a.txt' }
  ]
};

describe('chat-window', () => {
  it('sends the trimmed draft with Enter and clears it', async () => {
    // Arrange
    const onSend = vi.fn();
    await render(<ChatWindow title="Files" conversation={conversation} isConnected onSend={onSend} onStop={vi.fn()} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('  hello ');
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(onSend).toHaveBeenCalledExactlyOnceWith('hello');
    await expect.element(input).toHaveValue('');
  });

  it('starts a new line with Shift+Enter', async () => {
    // Arrange
    const onSend = vi.fn();
    await render(<ChatWindow title="Files" conversation={conversation} isConnected onSend={onSend} onStop={vi.fn()} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('one');
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}two');

    // Assert
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledExactlyOnceWith('one\ntwo');
  });

  it('keeps the draft while the agent is working', async () => {
    // Arrange
    const onSend = vi.fn();
    await render(
      <ChatWindow title="Files" conversation={{ ...conversation, isRunning: true }} isConnected onSend={onSend} onStop={vi.fn()} />
    );
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    await userEvent.keyboard('{Enter}');

    // Assert
    await expect.element(page.getByText('Thinking...', { exact: false })).toBeVisible();
    await expect.element(input).toHaveValue('next');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('opens a tool call to its output', async () => {
    await render(<ChatWindow title="Files" conversation={conversation} isConnected onSend={vi.fn()} onStop={vi.fn()} />);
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
    const props = { title: 'Files', isConnected: true, onSend: vi.fn(), onStop: vi.fn() };

    // Act
    const screen = await render(<ChatWindow {...props} conversation={writing} />);

    // Assert
    await expect.element(page.getByText('There is')).toBeVisible();
    expect(page.getByText('Thinking...').query()).toBeNull();
    await screen.rerender(<ChatWindow {...props} conversation={{ ...writing, writingId: null }} />);
    await expect.element(page.getByText('Thinking...')).toBeVisible();
  });

  it('offers Stop in place of Send while the agent replies', async () => {
    // Arrange
    const onStop = vi.fn();
    await render(
      <ChatWindow title="Files" conversation={{ ...conversation, isRunning: true }} isConnected onSend={vi.fn()} onStop={onStop} />
    );
    expect(page.getByRole('button', { name: 'Send' }).query()).toBeNull();

    // Act
    await page.getByRole('button', { name: 'Stop' }).click();

    // Assert
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('offers Stop beside Send while only a background command runs', async () => {
    const messages = conversation.messages.map((message) =>
      message.role === 'tool_use' ? { ...message, status: 'running' as const, output: null } : message
    );

    await render(<ChatWindow title="Files" conversation={{ ...conversation, messages }} isConnected onSend={vi.fn()} onStop={vi.fn()} />);

    await expect.element(page.getByRole('button', { name: 'Running ls' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeEnabled();
    await expect.element(page.getByRole('button', { name: 'Send' })).toBeVisible();
  });

  it('announces why the agent stopped', async () => {
    await render(
      <ChatWindow title="Files" conversation={{ ...conversation, error: 'No credit' }} isConnected onSend={vi.fn()} onStop={vi.fn()} />
    );

    await expect.element(page.getByRole('alert')).toHaveTextContent('No credit');
  });
});
