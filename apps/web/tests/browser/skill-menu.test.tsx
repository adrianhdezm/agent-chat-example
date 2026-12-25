import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { MessageComposer } from '~/components/message-composer';
import { noOpenThread } from '~/state/open-thread/open-thread.reducer';

import { agentOf, claude, skillOf, threadOf } from '../utils/stub-api';
import type { OpenThreadStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const told = (name: string) => ({ id: name, version: 1, name, description: `What ${name} does.`, invocableBy: 'anyone' as const });

/** A thread that has begun, with two skills of its own. */
const begun = { ...threadOf(1, 'Plans'), skills: [told('code-review'), told('release-notes')] };
const open = { ...noOpenThread, threadId: begun.id, entries: [{ role: 'user', content: 'hi' }] } as const;

/** With room over the box, where the menu opens: the box is at the foot of its page. */
const show = (stubs: Partial<OpenThreadStub> = {}) =>
  render(
    <StubContexts threads={{ threads: [begun] }} open={{ ...open, ...stubs }}>
      <div className="mt-80">
        <MessageComposer threadId="a" />
      </div>
    </StubContexts>
  );

const input = page.getByRole('textbox', { name: 'Message' });
const menu = page.getByRole('listbox', { name: 'Skills' });
const option = (name: string) => menu.getByRole('option', { name });
const names = () =>
  menu
    .getByRole('option')
    .elements()
    .map(({ firstChild }) => firstChild?.textContent);

describe('skill-menu', () => {
  it('offers the skills of the thread once a slash starts a word, those that fit what is typed, and says which is marked', async () => {
    await show();

    await input.fill('/');
    await expect.element(menu).toBeVisible();
    expect(names()).toEqual(['/code-review', '/release-notes']);
    await expect.element(option('/code-review')).toHaveTextContent('/code-reviewWhat code-review does.');
    await expect.element(option('/code-review')).toHaveAttribute('aria-selected', 'true');
    expect(input.element().getAttribute('aria-activedescendant')).toBe(option('/code-review').element().id);

    await input.fill('/rel');
    expect(names()).toEqual(['/release-notes']);
    await input.fill('/deploy');
    await expect.element(menu).not.toBeInTheDocument();
  });

  it('marks a skill with the arrows and puts it in the message with Enter, which sends nothing yet', async () => {
    // Arrange
    const send = vi.fn();
    await show({ send });
    await input.fill('/');

    // Act and assert
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(option('/release-notes')).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}');
    await expect.element(input).toHaveValue('/release-notes ');
    await expect.element(menu).not.toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();

    await userEvent.keyboard('for v2{Enter}');
    expect(send).toHaveBeenCalledExactlyOnceWith('/release-notes for v2', { files: [] });
  });

  it('puts a skill where its name was being typed with Tab, and the caret after it', async () => {
    await show();
    await input.fill('use /rel for v2');
    const box = input.element() as HTMLTextAreaElement;
    // Back to the end of the name, with the keys.
    await userEvent.keyboard('{ArrowLeft>7/}');
    await expect.element(menu).toBeVisible();

    await userEvent.keyboard('{Tab}');

    await expect.element(input).toHaveValue('use /release-notes for v2');
    await expect.element(input).toHaveFocus();
    await expect.poll(() => box.selectionStart).toBe(19);
  });

  it('picks the skill that is clicked, and leaves the focus in the box', async () => {
    await show();
    await input.fill('/');

    await option('/release-notes').click();

    await expect.element(input).toHaveValue('/release-notes ');
    await expect.element(input).toHaveFocus();
  });

  it('closes with Escape, which then does not stop the agent, and stays closed until more is typed', async () => {
    // Arrange
    const stop = vi.fn();
    await show({ stop, status: 'working' });
    await input.fill('/re');

    // Act and assert
    await userEvent.keyboard('{Escape}');
    await expect.element(menu).not.toBeInTheDocument();
    expect(stop).not.toHaveBeenCalled();
    await userEvent.keyboard('{ArrowLeft}{ArrowRight}');
    expect(menu.elements()).toHaveLength(0);

    await userEvent.keyboard('l');
    await expect.element(menu).toBeVisible();
    await userEvent.keyboard('{Escape}{Escape}');
    expect(stop).toHaveBeenCalledOnce();
  });

  it('sends a message that only looks like a call, as it was typed, with Enter', async () => {
    const send = vi.fn();
    await show({ send });

    await input.fill('/deploy now');
    await userEvent.keyboard('{Enter}');

    expect(send).toHaveBeenCalledExactlyOnceWith('/deploy now', { files: [] });
  });

  it('offers the skills of the agent that is picked until the first message, as the thread will take them', async () => {
    // Arrange
    const [notes, review] = [skillOf(1, 'release-notes'), skillOf(2, 'code-review')];
    const writer = { ...agentOf(3, 'Writer'), skillIds: [notes.id] };
    const fresh = threadOf(2, 'New Thread');
    const screen = (chosenAgentId: string | undefined) => (
      <StubContexts
        threads={{ threads: [fresh] }}
        agents={{ agents: [{ ...claude, skillIds: [review.id] }, writer] }}
        skills={{ skills: [review, notes] }}
        open={{ ...noOpenThread, threadId: fresh.id, chosenAgentId }}
      >
        <MessageComposer threadId="a" />
      </StubContexts>
    );

    // Act and assert
    const { rerender } = await render(screen(undefined));
    await expect.element(input).toHaveAttribute('placeholder', 'Type a message, or / for a skill...');
    await input.fill('/');
    expect(names()).toEqual(['/code-review']);
    await rerender(screen(writer.id));
    expect(names()).toEqual(['/release-notes']);
  });

  it('offers the skills its agent has by now once another model is picked for a thread that has begun, which it takes with that model', async () => {
    // Arrange
    const [notes, docs] = [skillOf(1, 'release-notes'), skillOf(3, 'docs')];
    const agent = { ...claude, skillIds: [notes.id, docs.id] };
    const screen = (chosenModel: 'claude-opus-5-6' | 'claude-opus-5-5' | null) => (
      <StubContexts
        threads={{ threads: [begun] }}
        agents={{ agents: [agent] }}
        skills={{ skills: [docs, notes] }}
        open={{ ...open, chosenModel }}
      >
        <div className="mt-80">
          <MessageComposer threadId="a" />
        </div>
      </StubContexts>
    );

    // Act and assert: its own, until a model it is not on is picked.
    const { rerender } = await render(screen(null));
    await input.fill('/');
    expect(names()).toEqual(['/code-review', '/release-notes']);
    await rerender(screen('claude-opus-5-5'));
    expect(names()).toEqual(['/code-review', '/release-notes']);
    await rerender(screen('claude-opus-5-6'));
    expect(names()).toEqual(['/docs', '/release-notes']);
  });

  it('leaves out a skill that no message can call, of the thread and of the agent that is picked', async () => {
    // Arrange
    const [notes, style] = [skillOf(1, 'release-notes'), { ...skillOf(4, 'style'), invocableBy: 'agent' as const }];
    const fresh = threadOf(2, 'New Thread');
    const ofThread = { ...begun, skills: [told('release-notes'), { ...told('style'), invocableBy: 'agent' as const }] };

    // Act and assert: in a thread that has begun.
    const { rerender } = await render(
      <StubContexts threads={{ threads: [ofThread] }} open={open}>
        <MessageComposer threadId="a" />
      </StubContexts>
    );
    await input.fill('/');
    expect(names()).toEqual(['/release-notes']);

    // And in one that has not.
    await rerender(
      <StubContexts
        threads={{ threads: [fresh] }}
        agents={{ agents: [{ ...claude, skillIds: [notes.id, style.id] }] }}
        skills={{ skills: [notes, style] }}
        open={{ ...noOpenThread, threadId: fresh.id }}
      >
        <MessageComposer threadId="a" />
      </StubContexts>
    );
    await input.fill('/');
    expect(names()).toEqual(['/release-notes']);
  });

  it('opens no menu, and says nothing of skills, in a thread without any', async () => {
    const plain = threadOf(3, 'Plain');
    await render(
      <StubContexts threads={{ threads: [plain] }} open={{ ...open, threadId: plain.id }}>
        <MessageComposer threadId="a" />
      </StubContexts>
    );

    await input.fill('/');

    await expect.element(input).toHaveAttribute('placeholder', 'Type a message...');
    expect(menu.elements()).toHaveLength(0);
    expect(input.element().hasAttribute('aria-autocomplete')).toBe(false);
  });
});
