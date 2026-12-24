import { randomUUID } from 'node:crypto';

import { type FakeMcpServer, startFakeMcpServer } from './utils/fake-mcp-server.ts';
import { AGENTS, expect, main, say, test, unique } from './utils/test.ts';

type Page = Parameters<typeof main>[0];
type Request = Page['request'];

/** Makes something over the API, and says its id. */
async function make(request: Request, path: string, data: object): Promise<string> {
  const response = await request.post(`/api/${path}`, { data });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** An agent of its own on the harness, without skills. */
const makeAgent = (request: Request, name: string, harness: (typeof AGENTS)[number], mcpServerIds: readonly string[] = []) =>
  make(request, 'agents', {
    name,
    harness: harness.toLowerCase(),
    model: null,
    effort: null,
    instructions: '',
    skillIds: [],
    mcpServerIds
  });

async function startThreadWith(page: Page, agent: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('New Thread', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Agent' }).click();
  await page.getByRole('option', { name: agent, exact: true }).click();
}

/** Gives a server to an agent, or takes it away, on the agent's own page, in a tab beside the thread. */
async function pickServer(page: Page, agentId: string, server: string, isPicked: boolean): Promise<void> {
  const tab = await page.context().newPage();
  await tab.goto(`/#/agents/${agentId}`);
  await tab.getByRole('checkbox', { name: server, exact: true }).setChecked(isPicked);
  await tab.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(tab.getByText('Saved', { exact: true })).toBeVisible();
  await tab.close();
}

test.describe('mcp', () => {
  let mcp: FakeMcpServer;
  test.beforeEach(async () => {
    mcp = await startFakeMcpServer();
  });
  test.afterEach(() => {
    mcp.close();
  });

  for (const harness of AGENTS) {
    test(`gives an old thread on ${harness} a server its agent was given since, and ends a call under way when it is taken away`, async ({
      page,
      request
    }) => {
      // Arrange
      const [server, agent] = [unique('hub'), unique('Agent')];
      await make(request, 'mcp-servers', { name: server, url: `${mcp.url}/mcp`, headers: [] });
      const agentId = await makeAgent(request, agent, harness);
      await startThreadWith(page, agent);
      await say(page, 'which servers');
      await expect(main(page)).toContainText('Answer 1: none');

      // Act and assert: the thread has it from its next turn, and its agent knows what was said.
      await pickServer(page, agentId, server, true);
      await say(page, 'which servers now');
      await expect(main(page)).toContainText(`Answer 2: ${server}`);
      await say(page, `call: ${server} echo`);
      await expect(main(page)).toContainText('The command is done.');
      await expect(main(page)).toContainText(`${server}: echo`);
      expect(mcp.calls).toMatchObject([{ tool: 'echo' }]);

      // Taken away while the agent waits for it: the call ends, and the agent goes on with its turn.
      await say(page, `call: ${server} wait`);
      await expect.poll(() => mcp.waiting()).toBe(1);
      await pickServer(page, agentId, server, false);
      await expect.poll(() => mcp.waiting()).toBe(0);
      await expect(main(page).getByText('The command is done.')).toHaveCount(2);

      await say(page, 'which servers are left');
      await expect(main(page)).toContainText('Answer 5: none');
      expect(mcp.calls.filter(({ tool }) => tool === 'wait')).toHaveLength(1);
    });

    test(`has a token reach its server alone, and the pass of ${harness} no command`, async ({ app, page, request }) => {
      // Arrange
      const [server, agent] = [unique('hub'), unique('Agent')];
      const value = `x${randomUUID()}`;
      const tokenId = await make(request, 'access-tokens', { name: unique('work'), value });
      const headers = [{ name: 'Authorization', text: 'Bearer', tokenId }];
      const serverId = await make(request, 'mcp-servers', { name: server, url: `${mcp.url}/{${tokenId}}/mcp`, headers });
      await makeAgent(request, agent, harness, [serverId]);
      const copy = `${unique('environment')}.txt`;

      // Act
      await startThreadWith(page, agent);
      await say(page, `call: ${server} echo`);
      await expect(main(page)).toContainText('The command is done.');
      await say(page, `run: env > ${copy}`);
      await expect(main(page).getByText('The command is done.')).toHaveCount(2);
      const commandLines = app.processes().join('\n');
      const environments = app.processes({ withEnvironment: true }).join('\n');
      const passes = [...environments.matchAll(/CORTEX_MCP_PASS=(\S+)/g)].map(([, pass = '']) => pass);

      // Assert: the server has it, and nothing of this app does.
      expect(mcp.calls).toEqual([{ tool: 'echo', path: `/${value}/mcp`, authorization: `Bearer ${value}` }]);
      expect(commandLines).toContain(`/${harness.toLowerCase()} `);
      expect(environments).not.toContain(value);
      expect(passes.length).toBeGreaterThan(0);
      expect(app.readFromThread(copy)).toContain('PATH=');
      expect(app.readFromThread(copy)).not.toContain('CORTEX_MCP_PASS');
      for (const secret of [value, ...new Set(passes)]) {
        expect(commandLines).not.toContain(secret);
        expect(app.log).not.toContain(secret);
        expect(app.filesWith(secret)).toEqual([]);
      }
      expect(app.log).toContain(`/mcp/${serverId}`);
    });

    test(`says in a thread on ${harness} that a server cannot be reached, and the agent answers all the same`, async ({
      page,
      request
    }) => {
      const [server, agent] = [unique('hub'), unique('Agent')];
      const serverId = await make(request, 'mcp-servers', { name: server, url: `${mcp.url}/mcp`, headers: [] });
      await makeAgent(request, agent, harness, [serverId]);
      mcp.close();

      await startThreadWith(page, agent);
      await say(page, 'which servers');

      await expect(page.getByText(`${server} could not be reached. Check that it is up.`)).toBeVisible();
      await expect(main(page)).toContainText('Answer 1: none');
    });
  }
});
