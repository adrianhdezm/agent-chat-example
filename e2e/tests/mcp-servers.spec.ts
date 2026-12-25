import { randomUUID } from 'node:crypto';

import { expect, main, test, unique } from './utils/test.ts';

test.describe('mcp servers', () => {
  test('keeps a server and the token its header and address include through a restart, and has the value in no file, log or answer', async ({
    app,
    page,
    request
  }) => {
    // Arrange
    const name = unique('github');
    const tokenName = unique('work');
    const value = `x${randomUUID()}`;
    // Enough of it to be no chance, and little enough to find a piece.
    const piece = value.slice(0, 9);
    await page.goto('/#/mcp-servers');

    // Act
    await page.getByRole('button', { name: 'New MCP server' }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Address', { exact: true }).fill('https://github.example.com/mcp');
    await page.getByRole('button', { name: 'Add header' }).click();
    await page.getByLabel('Token of header 1').click();
    await page.getByRole('option', { name: 'New token' }).click();
    const dialog = page.getByRole('dialog', { name: 'New token' });
    await dialog.getByLabel('Name', { exact: true }).fill(tokenName);
    await dialog.getByLabel('Token', { exact: true }).fill(value);
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByLabel('Address', { exact: true }).fill(`https://github.example.com/{${tokenName}}/mcp`);
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Bodies the server refuses: one that is no token, and one that is no JSON, which the parser says a piece of.
    const headers = { 'Content-Type': 'application/json' };
    const refused = await request.post('/api/access-tokens', { headers, data: JSON.stringify({ name: value, value, [value]: '' }) });
    const unread = await request.post('/api/access-tokens', { headers, data: Buffer.from(`{ "value": ${value} }`) });
    await app.stop();
    const kept = app.filesWith(piece);
    await app.start();

    // Assert
    expect([refused.status(), unread.status()]).toEqual([400, 400]);
    const servers = await request.get('/api/mcp-servers');
    const tokens = await request.get('/api/access-tokens');
    const answers = [await refused.text(), await unread.text(), await servers.text(), await tokens.text()].join('\n');
    expect(answers).toContain(name);
    expect(answers).toContain(tokenName);
    expect(answers).not.toContain(piece);
    expect(kept).toEqual([]);
    expect(app.log).toContain('/api/access-tokens');
    expect(app.log).not.toContain(piece);
    await page.reload();
    await expect(main(page).getByRole('listitem').filter({ hasText: name })).toContainText('1 header');
    await expect(main(page).getByRole('listitem').filter({ hasText: name })).toContainText(`https://github.example.com/{${tokenName}}/mcp`);
    await page.goto('/#/settings/tokens');
    const row = main(page).getByRole('listitem').filter({ hasText: tokenName });
    await expect(row).toContainText(`Used by ${name}`);
    await expect(row).not.toContainText('Enter it again');
  });
});
