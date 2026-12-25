import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadPage } from '~/pages/thread.page';

import { PageFrame } from '../utils/page-frame';
import { type OpenThreadStub, StubContexts } from '../utils/stub-contexts';

function Screen(open: Partial<OpenThreadStub>) {
  return (
    <StubContexts open={{ threadId: 'a', ...open }}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

describe('message-draft', () => {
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

  it('brings back what was sent with the arrows, until it is changed', async () => {
    // Arrange
    await render(
      <Screen
        entries={[
          { role: 'user', content: 'list files' },
          { role: 'user', content: 'list files' },
          { role: 'user', content: 'first\nsecond' }
        ]}
      />
    );
    const input = page.getByRole('textbox', { name: 'Message' });
    await expect.element(input).toHaveFocus();

    // Act and assert
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(input).toHaveValue('first\nsecond');
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(input).toHaveValue('list files');
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(input).toHaveValue('list files');
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(input).toHaveValue('first\nsecond');
    await userEvent.keyboard('!{ArrowUp}');
    await expect.element(input).toHaveValue('first\nsecond!');
    await input.clear();
    await userEvent.keyboard('{ArrowUp}{ArrowDown}');
    await expect.element(input).toHaveValue('');
  });
});
