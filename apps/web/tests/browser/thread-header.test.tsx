import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { ThreadHeader } from '~/components/thread-header';
import { SidebarProvider } from '~/components/ui/sidebar';

import { threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const workingCopyId = '00000000-0000-4000-8000-0000000000c1';
const plans = { ...threadOf(1, 'Plans'), workingCopyId };
const review = { ...threadOf(2, 'Review'), workingCopyId, agent: { ...plans.agent, name: 'Reviewer' } };
const add = page.getByRole('button', { name: 'Add another agent' });

describe('thread-header', () => {
  it('leads to who works in the same files, and puts another agent there', async () => {
    const added = { ...threadOf(3, 'New Thread'), workingCopyId };
    const create = vi.fn(() => Promise.resolve(added));
    const open = vi.fn();
    await render(
      <StubContexts threads={{ threads: [plans, review], create }} open={{ threadId: plans.id, open }}>
        <SidebarProvider>
          <ThreadHeader />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: 'Reviewer works in the same files: open “Review”' }).click();
    expect(open).toHaveBeenLastCalledWith(review.id);
    await add.click();

    expect(create).toHaveBeenCalledExactlyOnceWith(plans.id);
    await expect.poll(() => open.mock.lastCall).toEqual([added.id]);
  });

  it('offers no other agent while a thread has no files of its own', async () => {
    const alone = threadOf(1, 'Plans');
    await render(
      <StubContexts threads={{ threads: [alone] }} open={{ threadId: alone.id }}>
        <SidebarProvider>
          <ThreadHeader />
        </SidebarProvider>
      </StubContexts>
    );

    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
    expect(add.elements()).toHaveLength(0);
  });
});
