import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { MessageList } from '~/components/message-list';
import { type OpenThreadState, type SpokenMessage, type ToolUse, noOpenThread } from '~/state/open-thread/open-thread.reducer';

import { threadOf as listedThread, projectOf, repositoryOf } from '../utils/stub-api';
import { type OpenThreadStub, StubContexts } from '../utils/stub-contexts';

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

  it('says before the first message which repositories the thread will have', async () => {
    const webshop = { ...projectOf(1, 'Webshop'), repositories: [repositoryOf(1, 'api'), repositoryOf(2, 'web')] };
    const thread = { ...listedThread(1, 'Plans'), projectId: webshop.id };

    await render(
      <StubContexts threads={{ threads: [thread] }} projects={{ projects: [webshop] }} open={{ ...threadOf(), threadId: thread.id }}>
        <MessageList />
      </StubContexts>
    );

    await expect.element(page.getByText('It gets a fresh worktree of api and web with your first message')).toBeVisible();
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

  describe('messages that wait', () => {
    const two = { content: 'And the plan?', commandId: '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a02', isNext: false };
    const three = { content: 'And when?', commandId: '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a03', isNext: true };
    const waiting: OpenThreadState = { ...threadOf('Hello'), status: 'working', queuedMessages: [three, two] };
    const queued = () => page.getByRole('list', { name: 'Queued messages' }).getByRole('listitem');
    const show = (stub: Partial<OpenThreadStub> = {}) =>
      render(
        <StubContexts open={{ ...waiting, ...stub }}>
          <MessageList />
        </StubContexts>
      );

    it('shows them at the end of the thread, in a dashed bubble each, those that go next first', async () => {
      await show();

      await expect.element(queued().nth(0)).toHaveTextContent('You, queued: And when?Up next');
      await expect.element(queued().nth(1)).toHaveTextContent('You, queued: And the plan?Queued');
      const bubble = queued().nth(1).element().querySelector('[data-slot=bubble-content]');
      expect(bubble && getComputedStyle(bubble).borderStyle).toBe('dashed');
      const reply = page.getByText('Hello').element();
      expect(reply.compareDocumentPosition(queued().nth(0).element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('sends one now, edits it or removes it, by the id of its send', async () => {
      // Arrange
      const [sendNow, editQueued, unqueue] = [vi.fn(), vi.fn(), vi.fn()];
      await show({ sendNow, editQueued, unqueue });
      const plan = queued().nth(1);

      // Act
      await plan.getByRole('button', { name: 'Send now' }).click();
      await plan.getByRole('button', { name: 'Edit queued message' }).click();
      await plan.getByRole('button', { name: 'Remove queued message' }).click();

      // Assert
      expect(sendNow).toHaveBeenCalledExactlyOnceWith(two.commandId);
      expect(editQueued).toHaveBeenCalledExactlyOnceWith(two.commandId);
      expect(unqueue).toHaveBeenCalledExactlyOnceWith(two.commandId);
    });

    it('does not offer to send one now that goes next already', async () => {
      await show();

      await expect.element(queued().nth(0).getByRole('button', { name: 'Send now' })).toBeDisabled();
      await expect.element(queued().nth(1).getByRole('button', { name: 'Send now' })).toBeEnabled();
    });

    it.each<[string, Partial<OpenThreadStub>]>([
      ['is asked out of the queue', { editRequest: three.commandId }],
      ['is in the message box', { editedMessage: { content: 'And why?', commandId: '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a04' } }]
    ])('edits one at a time: not while another %s', async (_case, stub) => {
      await show(stub);

      await expect.element(queued().nth(1).getByRole('button', { name: 'Edit queued message' })).toBeDisabled();
      await expect.element(queued().nth(1).getByRole('button', { name: 'Remove queued message' })).toBeEnabled();
    });

    it('offers nothing while the server cannot be reached', async () => {
      await show({ isConnected: false });

      for (const name of ['Send now', 'Edit queued message', 'Remove queued message']) {
        await expect.element(queued().nth(1).getByRole('button', { name })).toBeDisabled();
      }
    });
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

    const writing = (lines: number) => {
      const content = Array.from({ length: lines }, (_, index) => `Written ${String(index)}`).join('\n\n');
      return show([...history, question('Third question'), { role: 'assistant', content, isPartial: true }], 'working');
    };
    const written = (line: number) => page.getByText(`Written ${String(line)}`, { exact: true });

    it('follows a reply to its end as it is written', async () => {
      const screen = await render(show([...history, question('Third question')], 'working'));
      await settle();

      for (const lines of [5, 15, 30, 60]) {
        await screen.rerender(writing(lines));
        await expect.element(written(lines - 1)).toBeInViewport({ ratio: 1 });
      }
    });

    it('lets a reader scroll up from a reply as it is written, and follows it again from its end', async () => {
      // Arrange
      const screen = await render(show([...history, question('Third question')], 'working'));
      await settle();
      await screen.rerender(writing(40));
      await expect.element(written(39)).toBeInViewport({ ratio: 1 });

      // Act and assert
      viewport().dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
      viewport().scrollTop -= 200;
      await settle();
      const readAt = viewport().scrollTop;
      await screen.rerender(writing(50));
      await settle();
      expect(viewport().scrollTop).toBe(readAt);
      await page.getByRole('button', { name: 'Scroll to end' }).click();
      await expect.element(written(49)).toBeInViewport({ ratio: 1 });
      await settle();
      await screen.rerender(writing(60));
      await expect.element(written(59)).toBeInViewport({ ratio: 1 });
    });

    it('opens a thread at the end while the agent works in it, and on its last question when not', async () => {
      const screen = await render(writing(60));
      await expect.element(written(59)).toBeInViewport({ ratio: 1 });
      await screen.unmount();

      await render(show([...history, question('Third question'), answer(60)]));
      await settle();
      expect(topOf('Third question')).toBeGreaterThan(0);
      expect(topOf('Third question')).toBeLessThan(60);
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

    it('keeps a tool call where it is when it is opened from the end, also while the agent works', async () => {
      // Arrange
      const tool = { role: 'tool_use', toolUseId: 't1', toolName: 'write', toolInput: { content: 'text' } } as const;
      const entries = [...history, { ...tool, status: 'done' } as const, answer(3)];
      const screen = await render(show(entries, 'working'));
      await settle();
      const line = page.getByRole('button', { name: /^Write/ });
      const topOfLine = () => Math.round(line.element().getBoundingClientRect().top);
      const before = topOfLine();

      // Act and assert
      await line.click();
      await expect.element(page.getByText('content:', { exact: false })).toBeVisible();
      await settle();
      expect(topOfLine()).toBe(before);
      await screen.rerender(show([...entries, answer(5)], 'working'));
      await settle();
      expect(topOfLine()).toBe(before);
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

      // Assert
      const panel = page.getByText('content:', { exact: false }).element().closest('pre');
      await expect.poll(() => panel?.getBoundingClientRect().bottom).toBeLessThanOrEqual(viewport().getBoundingClientRect().bottom);
      await settle();
      await expect.element(line).toBeInViewport({ ratio: 1 });
    });
  });

  it.each([
    ['how it ended and what it took', 'stopped', 'Stopped', '1.2s · 1.2K tokens in (900 cached), 30 out'],
    ['that the server stopped during it, as nothing else is known', 'interrupted', 'Interrupted', 'The server stopped during this turn']
  ] as const)('shows at the end of a turn %s', async (_case, outcome, title, description) => {
    const turnEnd = {
      role: 'turn_ended',
      outcome,
      durationMs: 1200,
      inputTokens: 1200,
      cachedInputTokens: 900,
      cacheWriteInputTokens: 200,
      outputTokens: 30
    } as const;

    await render(<Screen thread={{ ...noOpenThread, threadId: 'a', entries: [{ role: 'user', content: 'hi' }, turnEnd] }} />);

    await expect.element(page.getByText(title, { exact: true })).toBeVisible();
    await expect.element(page.getByText(description)).toBeVisible();
  });

  it.each([
    ['with its effort', 'claude-haiku-5-5', 'high', 'claude-haiku-5-5 · high · 1.2s · 1.2K tokens in (900 cached), 30 out'],
    ['alone, when it takes no effort', 'claude-haiku-4-5', undefined, 'claude-haiku-4-5 · 1.2s · 1.2K tokens in (900 cached), 30 out']
  ] as const)(
    'names the model that wrote a reply in the footer of its turn, %s, before what the turn took',
    async (_case, model, effort, footer) => {
      const turnEnd = {
        outcome: 'completed',
        durationMs: 1200,
        inputTokens: 1200,
        cachedInputTokens: 900,
        cacheWriteInputTokens: 200,
        outputTokens: 30
      } as const;
      const entries: OpenThreadState['entries'] = [
        { role: 'user', content: 'hi', model },
        { role: 'assistant', content: 'Hello' },
        { role: 'turn_ended', ...turnEnd, model, ...(effort === undefined ? {} : { effort }) }
      ];

      await render(<Screen thread={{ ...noOpenThread, threadId: 'a', entries }} />);

      await expect.element(page.getByText(footer)).toBeVisible();
    }
  );

  describe('a switch of model or effort', () => {
    // As the server has it once the last message ran: on Haiku, asked for the most.
    const listed = { ...listedThread(1, 'Plans'), model: 'claude-haiku-5-5', effort: 'max' } as const;
    const entries: SpokenMessage[] = [
      { role: 'user', content: 'One', model: 'claude-opus-5-5', effort: 'medium' },
      { role: 'assistant', content: 'First reply' },
      { role: 'user', content: 'Two', model: 'claude-haiku-5-5', effort: 'medium', switched: { model: 'claude-haiku-5-5' } },
      { role: 'assistant', content: 'Second reply' },
      { role: 'user', content: 'Three', model: 'claude-haiku-5-5', effort: 'max', switched: { effort: 'max' } },
      { role: 'assistant', content: 'Third reply' }
    ];
    const show = (open: Partial<OpenThreadStub> = {}) =>
      render(
        <StubContexts threads={{ threads: [listed] }} open={{ threadId: listed.id, entries, ...open }}>
          <MessageList />
        </StubContexts>
      );
    const undo = page.getByRole('button', { name: 'Undo' });

    it('is said above the message that first ran with it, with nothing to take back', async () => {
      await show();

      const log = page.getByRole('log');
      await expect.element(log).toMatchTextContent(/First reply.*Switched to claude-haiku-5-5You: Two/);
      await expect.element(log).toMatchTextContent(/Second reply.*Switched to max effortYou: Three/);
      expect(undo.elements()).toHaveLength(0);
    });

    it.each([
      ['the model that is picked, which keeps the effort asked for', { chosenModel: 'claude-sonnet-5-6' }, 'Switched to claude-sonnet-5-6'],
      ['the effort that is picked', { chosenEffort: 'low' }, 'Switched to low effort'],
      ['a model that takes no effort', { chosenModel: 'claude-haiku-4-5' }, 'Switched to claude-haiku-4-5']
    ] as const)('is said at the end for %s, and can be taken back', async (_case, picks, line) => {
      const undoSwitch = vi.fn();
      await show({ ...picks, undoSwitch });
      await expect.element(page.getByText(line, { exact: true })).toBeVisible();

      await undo.click();

      expect(undoSwitch).toHaveBeenCalledOnce();
    });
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
