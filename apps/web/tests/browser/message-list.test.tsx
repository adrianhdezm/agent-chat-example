import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { MessageList } from '~/components/message-list';
import { type OpenThreadState, type SpokenMessage, type ToolUse, noOpenThread } from '~/lib/open-thread';

import { threadOf as listedThread } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

function threadOf(...contents: string[]): OpenThreadState {
  return { ...noOpenThread, threadId: 'a', entries: contents.map((content) => ({ role: 'assistant', content })) };
}

function Screen({ thread }: { readonly thread: OpenThreadState }) {
  return (
    <div className="flex h-100 flex-col">
      <StubContexts open={thread}>
        <MessageList />
      </StubContexts>
    </div>
  );
}

describe('message-list', () => {
  it('says which agent a reply is from', async () => {
    const codexThread = { ...listedThread(1, 'Plans'), agent: { id: 'x', name: 'Reviewer', harness: 'codex' } } as const;

    await render(
      <StubContexts threads={{ threads: [codexThread] }} open={{ ...threadOf('Hello'), threadId: codexThread.id }}>
        <MessageList />
      </StubContexts>
    );

    await expect.element(page.getByText('Reviewer:')).toBeInTheDocument();
  });

  it('scrolls to a new message', async () => {
    // Arrange
    const replies = Array.from({ length: 10 }, (_, index) => `Reply ${String(index)}\n${'Some text. '.repeat(40)}`);
    const screen = await render(<Screen thread={threadOf(...replies)} />);

    // Act
    await screen.rerender(<Screen thread={threadOf(...replies, 'The last one')} />);

    // Assert
    await expect.element(page.getByText('The last one', { exact: false })).toBeInViewport();
  });

  describe('scrolling', () => {
    const question = (content: string): SpokenMessage => ({ role: 'user', content });
    const answer = (lines: number): SpokenMessage => ({
      role: 'assistant',
      content: Array.from({ length: lines }, (_, index) => `Line ${String(index)}`).join('\n\n')
    });
    const history = [question('First question'), answer(20), question('Second question'), answer(20)];
    const show = (entries: OpenThreadState['entries'], status: OpenThreadState['status'] = 'idle') => (
      <Screen thread={{ ...noOpenThread, threadId: 'a', entries, status }} />
    );
    const viewport = () => page.getByRole('region', { name: 'Messages' }).element();
    const topOf = (text: string) =>
      Math.round(page.getByText(text, { exact: false }).element().getBoundingClientRect().top - viewport().getBoundingClientRect().top);
    /** Lets the scroller, its observers and a smooth scroll come to rest. */
    const settle = async () => {
      let previous = -1;
      await expect
        .poll(
          () => {
            const isStill = viewport().scrollTop === previous;
            previous = viewport().scrollTop;
            return isStill;
          },
          { interval: 150 }
        )
        .toBe(true);
    };

    it('brings a new question to the top and keeps it there when the reply comes', async () => {
      // Arrange
      const screen = await render(show(history));
      await settle();

      // Act
      await screen.rerender(show([...history, question('Third question')], 'working'));
      await settle();
      const sentAt = topOf('Third question');
      await screen.rerender(show([...history, question('Third question'), { role: 'assistant', content: 'Short' }]));
      await settle();

      // Assert
      const rows = [...viewport().querySelectorAll('[data-message-id]')];
      const previous = rows.at(-3)?.getBoundingClientRect();
      expect(previous?.bottom).toBeLessThanOrEqual(viewport().getBoundingClientRect().top);
      expect(sentAt).toBeGreaterThan(0);
      expect(sentAt).toBeLessThan(60);
      expect(topOf('Third question')).toBe(sentAt);
    });

    it('shows a reply taller than the screen from its start', async () => {
      // Arrange
      const screen = await render(show([question('Why?')], 'working'));

      // Act
      await screen.rerender(show([question('Why?'), answer(60)]));
      await settle();

      // Assert
      await expect.element(page.getByText('Line 0', { exact: true })).toBeInViewport();
      await expect.element(page.getByText('Line 59', { exact: true })).not.toBeInViewport();
      expect(viewport().scrollTop).toBeGreaterThan(0);
    });

    it('follows a reply as it is written, until its start reaches the top', async () => {
      // Arrange
      const screen = await render(show([...history, question('Third question')], 'working'));
      await settle();
      const reply = (lines: number) => Array.from({ length: lines }, (_, index) => `Written ${String(index)}`).join('\n\n');
      const writing = (lines: number) =>
        show([...history, question('Third question'), { role: 'assistant', content: reply(lines), isPartial: true }], 'working');

      // Act
      for (const lines of [5, 15, 30, 60]) {
        await screen.rerender(writing(lines));
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await settle();

      // Assert
      await expect.element(page.getByText('Written 0', { exact: true })).toBeInViewport();
      await expect.element(page.getByText('Written 59', { exact: true })).not.toBeInViewport();
      expect(topOf('Third question')).toBeLessThan(0);
    });

    it('leaves a reader who has scrolled away where they are', async () => {
      // Arrange
      const screen = await render(show(history, 'working'));
      await settle();
      viewport().dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
      viewport().scrollTop = 100;
      await settle();

      // Act
      await screen.rerender(show([...history, { role: 'assistant', content: 'More' }], 'working'));
      await settle();

      // Assert
      expect(viewport().scrollTop).toBe(100);
    });

    it('leaves a reader where they are when a message that waited starts its turn', async () => {
      // Arrange
      const screen = await render(show(history, 'working'));
      await settle();
      viewport().dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
      viewport().scrollTop = 100;
      await settle();

      // Act
      await screen.rerender(show([...history, { ...question('It waited'), hasWaited: true }], 'working'));
      await settle();

      // Assert
      expect(viewport().scrollTop).toBe(100);
    });

    it('shows a message that waited to a reader at the end', async () => {
      // Arrange
      const screen = await render(show([question('Why?'), answer(4)], 'working'));
      await settle();

      // Act
      await screen.rerender(show([question('Why?'), answer(4), { ...question('It waited'), hasWaited: true }], 'working'));
      await settle();

      // Assert
      await expect.element(page.getByText('It waited', { exact: false })).toBeInViewport({ ratio: 1 });
      await expect.element(page.getByText('Thinking...')).toBeInViewport({ ratio: 1 });
    });

    it('scrolls to what a tool opens to, without losing its line', async () => {
      // Arrange
      const toolUse: ToolUse = {
        role: 'tool_use',
        toolUseId: 't1',
        toolName: 'write',
        toolInput: { content: 'text\n'.repeat(40) },
        status: 'done'
      };
      await render(show([...history, toolUse]));
      await settle();
      const line = page.getByRole('button', { name: /^Write/ });

      // Act
      await line.click();
      await expect.element(page.getByText('content:', { exact: false })).toBeVisible();
      await settle();

      // Assert
      await expect.element(line).toBeInViewport({ ratio: 1 });
      const panel = page.getByText('content:', { exact: false }).element().closest('pre');
      expect(panel?.getBoundingClientRect().bottom).toBeLessThanOrEqual(viewport().getBoundingClientRect().bottom);
    });
  });

  it.each([
    ['how it ended and what it took', 'stopped', 'Stopped', '1.2s · 1.2K tokens in (900 cached), 30 out'],
    ['that the server stopped during it, as nothing else is known', 'interrupted', 'Interrupted', 'The server stopped during this turn']
  ] as const)('shows at the end of a turn %s', async (_case, outcome, title, description) => {
    const turnEnd = { role: 'turn_ended', outcome, durationMs: 1200, inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 } as const;

    await render(<Screen thread={{ ...noOpenThread, threadId: 'a', entries: [{ role: 'user', content: 'hi' }, turnEnd] }} />);

    await expect.element(page.getByText(title, { exact: true })).toBeVisible();
    await expect.element(page.getByText(description)).toBeVisible();
  });

  it('shows files a harness changed without a tool as one more tool call', async () => {
    const fileChange: ToolUse = {
      role: 'tool_use',
      toolUseId: 'c1',
      toolName: 'fileChange',
      toolInput: { changes: [{ path: 'src/a.ts', kind: 'updated' }] },
      status: 'done'
    };

    await render(<Screen thread={{ ...noOpenThread, threadId: 'a', entries: [fileChange] }} />);

    await expect.element(page.getByRole('button', { name: 'Files edited src/a.ts' })).toBeVisible();
  });

  it('shows HTML the agent wrote as text', async () => {
    const { container } = await render(<Screen thread={threadOf('<b id="raw">bold</b>')} />);

    await expect.element(page.getByText('<b id="raw">bold</b>', { exact: false })).toBeVisible();
    expect(container.querySelector('#raw')).toBeNull();
  });

  it('shows what the agent wrote as markdown', async () => {
    await render(<Screen thread={threadOf('## Plan\n\n```ts\nconst a = 1;\n```')} />);

    await expect.element(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
    await expect.element(page.getByText('const a = 1;')).toBeVisible();
  });

  it('keeps the line breaks the agent wrote, and only those', async () => {
    const { container } = await render(
      <Screen thread={threadOf('one\ntwo\nthree\n\n- a\n- b\n\n| x | y |\n| - | - |\n| 1 | 2 |\n\n```text\n1\n2\n```')} />
    );

    await expect.element(page.getByText('three', { exact: false })).toBeVisible();
    const typeset = container.querySelector('.typeset');
    expect(typeset?.querySelector('p')?.innerText).toBe('one\ntwo\nthree');
    expect(typeset?.querySelectorAll('br')).toHaveLength(2);
  });

  it('links to an image the agent wrote instead of loading it', async () => {
    const { container } = await render(<Screen thread={threadOf('![a chart](https://example.com/chart.png)')} />);

    await expect.element(page.getByRole('link', { name: 'a chart' })).toHaveAttribute('href', 'https://example.com/chart.png');
    expect(container.querySelector('img')).toBeNull();
  });
});
