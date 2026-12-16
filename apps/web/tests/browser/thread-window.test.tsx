import { useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { MAX_MESSAGE_LENGTH } from '@agent-chat/protocol';

import { ThreadWindow } from '~/components/thread-window';
import { SidebarProvider } from '~/components/ui/sidebar';
import type { OpenThreadContextValue } from '~/contexts/open-thread-context';
import { type OpenThreadState, noOpenThread } from '~/lib/open-thread';

import { StubContexts } from '../utils/stub-contexts';

const thread: OpenThreadState = {
  ...noOpenThread,
  threadId: 'a',
  messages: [
    { role: 'user', content: 'list files' },
    { role: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls', description: 'List the files' } }
  ]
};

function Screen(open: Partial<OpenThreadContextValue>) {
  return (
    <StubContexts open={{ ...thread, ...open }}>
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

  it.each(['opening', 'sending', 'working', 'stopping'] as const)('takes no message while it is %s', async (status) => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} status={status} />);

    // Act
    await page.getByRole('textbox', { name: 'Message' }).fill('next');
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).not.toHaveBeenCalled();
    await expect.element(page.getByRole('textbox', { name: 'Message' })).toHaveValue('next');
  });

  it('stops the agent with the button or Escape, and keeps the draft', async () => {
    // Arrange
    const stop = vi.fn();
    await render(<Screen stop={stop} status="working" />);
    const input = page.getByRole('textbox', { name: 'Message' });
    await input.fill('next');

    // Act
    await userEvent.keyboard('{Escape}');
    await page.getByRole('button', { name: 'Stop' }).click();

    // Assert
    expect(stop).toHaveBeenCalledTimes(2);
    await expect.element(input).toHaveValue('next');
  });

  it('asks only once', async () => {
    await render(<Screen status="stopping" />);

    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeDisabled();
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

  it('keeps the next message in the box while the agent is thinking', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} messages={thread.messages.slice(0, 1)} status="working" />);
    const input = page.getByRole('textbox', { name: 'Message' });

    // Act
    await input.fill('next');
    await userEvent.keyboard('{Enter}');

    // Assert
    await expect.element(page.getByText('Thinking...')).toBeVisible();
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
    await render(<Screen messages={[...thread.messages, read, read]} />);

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

  it('does not call a thread empty before its messages are in', async () => {
    await render(<Screen messages={[]} status="opening" />);

    await expect.element(page.getByText('Opening the thread')).toBeInTheDocument();
    expect(page.getByText('Ask the Agent a question...').query()).toBeNull();
  });

  it('marks where the agent was stopped', async () => {
    await render(<Screen messages={[...thread.messages, { role: 'stopped' }]} />);

    await expect.element(page.getByText('Stopped')).toBeVisible();
  });

  it('announces why the agent stopped', async () => {
    await render(<Screen error="No agent" />);

    await expect.element(page.getByRole('alert')).toHaveTextContent('No agent');
  });
});
