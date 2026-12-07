import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { Markdown } from '~/components/markdown';

describe('markdown', () => {
  it('opens links in a new tab', async () => {
    await render(<Markdown>{'See [the docs](https://example.com/docs).'}</Markdown>);

    const link = page.getByRole('link', { name: 'the docs (opens in a new tab)' });
    await expect.element(link).toHaveAttribute('href', 'https://example.com/docs');
    await expect.element(link).toHaveAttribute('target', '_blank');
  });

  it('shows an image as a link, so nothing loads by itself', async () => {
    const { container } = await render(<Markdown>{'![chart](https://example.com/x.png?data=secret)'}</Markdown>);

    await expect.element(page.getByRole('link', { name: 'chart (opens in a new tab)' })).toBeVisible();
    expect(container.querySelector('img')).toBeNull();
  });

  it('drops a link that would run a script, and shows HTML as text', async () => {
    const { container } = await render(<Markdown>{'[click](javascript:alert(1)) <b id="raw">bold</b>'}</Markdown>);

    await expect.element(page.getByText('click', { exact: false }).first()).toBeVisible();
    expect(container.innerHTML).not.toContain('javascript:');
    expect(container.querySelector('#raw')).toBeNull();
  });

  it('shows fenced code with its language, highlighted once the grammar loads', async () => {
    const { container } = await render(<Markdown>{'```python\nprint("hi")\n```'}</Markdown>);

    await expect.element(page.getByText('python')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Copy' })).toBeVisible();
    await expect.poll(() => container.querySelectorAll('code [style*="--shiki"]').length).toBeGreaterThan(1);
    expect(container.querySelector('code')?.textContent).toBe('print("hi")');
  });
});
