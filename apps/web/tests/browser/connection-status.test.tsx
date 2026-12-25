import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { ConnectionStatus } from '~/components/connection-status';

import { harnessesWith } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

describe('connection-status', () => {
  it.each([
    ['both that work', true, harnessesWith('ready', 'ready'), 'Claude: Connected. Codex: Connected.'],
    ['only the one that is set up', true, harnessesWith('not_set_up', 'ready'), 'Codex: Connected.'],
    ['one whose login is refused', true, harnessesWith('ready', 'refused'), 'Claude: Connected. Codex: Login refused.'],
    ['that none is set up', true, harnessesWith('not_set_up', 'not_set_up'), 'Not set up'],
    ['only the connection before the server said', true, null, 'Connected'],
    ['that the server is gone, whatever it could run', false, harnessesWith('ready', 'ready'), 'Disconnected']
  ])('says %s', async (_case, isConnected, harnesses, text) => {
    await render(
      <StubContexts open={{ isConnected }} agents={{ harnesses }}>
        <ConnectionStatus />
      </StubContexts>
    );

    await expect.element(page.getByRole('status')).toHaveTextContent(text);
  });
});
