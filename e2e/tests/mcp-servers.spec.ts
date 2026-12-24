import { randomUUID } from 'node:crypto';

import { expect, main, test, unique } from './utils/test.ts';

test.describe('mcp servers', () => {
  test('keeps a token through a restart, and has it as it is in no file, log or answer', async ({ app, page, request }) => {
    // Arrange
    const name = unique('github');
    const token = `known-token-${randomUUID()}`;
    await page.goto('/#/mcp-servers');

    // Act
    await page.getByRole('button', { name: 'New MCP server' }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Address', { exact: true }).fill('https://github.example.com/mcp');
    await page.getByLabel('Token', { exact: true }).fill(token);
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Bodies the server refuses: one that is no server, and one that is no JSON, which the parser puts in the error it throws.
    const headers = { 'Content-Type': 'application/json' };
    const refused = await request.post('/api/mcp-servers', { headers, data: JSON.stringify({ name: token, url: token, token }) });
    const unread = await request.post('/api/mcp-servers', { headers, data: Buffer.from(`{ "token": "${token}", }`) });
    await app.stop();
    const kept = app.filesWith(token);
    await app.start();

    // Assert
    expect([refused.status(), unread.status()]).toEqual([400, 400]);
    const listed = await request.get('/api/mcp-servers');
    const answers = [await refused.text(), await unread.text(), await listed.text()].join('\n');
    expect(answers).toContain(name);
    expect(answers).not.toContain(token);
    expect(kept).toEqual([]);
    expect(app.log).toContain('/api/mcp-servers');
    expect(app.log).not.toContain(token);
    await page.reload();
    await expect(main(page).getByRole('listitem').filter({ hasText: name })).toContainText('Token saved');
  });
});
