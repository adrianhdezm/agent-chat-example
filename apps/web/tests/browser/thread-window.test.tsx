import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadWindow } from '~/components/thread-window';
import { SidebarProvider } from '~/components/ui/sidebar';
import type { OpenConversation } from '~/contexts/conversation-context';
import { type Conversation, noConversation } from '~/lib/conversation';

import { StubContexts } from '../utils/stub-contexts';

const conversation: Conversation = {
  ...noConversation,
  threadId: 'a',
  messages: [
    { role: 'user', content: 'list files' },
    { role: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls', description: 'List the files' } }
  ]
};

function Screen(open: Partial<OpenConversation>) {
  return (
    <StubContexts open={{ conversation, ...open }}>
      <SidebarProvider>
        <ThreadWindow />
      </SidebarProvider>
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
    await expect.element(input).toHaveValue('one\ntwo');
    expect(send).not.toHaveBeenCalled();
  });

  it('does not offer to send a blank draft', async () => {
    await render(<Screen />);

    await page.getByRole('textbox', { name: 'Message' }).fill('   ');

    await expect.element(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('keeps the next message in the box while the agent is thinking', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} conversation={{ ...conversation, messages: conversation.messages.slice(0, 1), isLoading: true }} />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    await userEvent.keyboard('{Enter}');

    // Assert
    await expect.element(page.getByText('Thinking...')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Send' })).toBeDisabled();
    await expect.element(input).toHaveValue('next');
    expect(send).not.toHaveBeenCalled();
  });

  it('takes no message while disconnected', async () => {
    await render(<Screen isConnected={false} />);

    await expect.element(page.getByRole('status')).toHaveTextContent('Disconnected');
    await expect.element(page.getByRole('textbox', { name: 'Message' })).toBeDisabled();
  });

  it('opens a tool call to its whole input', async () => {
    await render(<Screen />);
    expect(page.getByText('List the files', { exact: false }).query()).toBeNull();

    await page.getByRole('button', { name: 'Bash ls' }).click();

    await expect.element(page.getByText('List the files', { exact: false })).toBeVisible();
  });

  it('sums up tools used one after the other, and opens to each of them', async () => {
    // Arrange
    const read = { role: 'tool_use', toolName: 'Read', toolInput: { file_path: 'a.ts' } } as const;
    await render(<Screen conversation={{ ...conversation, messages: [...conversation.messages, read, read] }} />);

    // Act
    await page.getByRole('button', { name: '3 tool calls Bash, Read ×2' }).click();

    // Assert
    await expect.element(page.getByRole('button', { name: 'Bash ls' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Read a.ts' }).elements()).toHaveLength(2);
  });

  it('shows the tool the agent is on while it works', async () => {
    await render(<Screen conversation={{ ...conversation, isLoading: true }} />);

    await expect.element(page.getByRole('button', { name: 'Bash ls' })).toBeVisible();
    expect(page.getByText('Thinking...').query()).toBeNull();
  });

  it('announces why the agent stopped', async () => {
    await render(<Screen conversation={{ ...conversation, error: 'No agent' }} />);

    await expect.element(page.getByRole('alert')).toHaveTextContent('No agent');
  });
});
