import { describe, expect, it } from 'vitest';

import { toConfigOverrides } from '../src/config.ts';

describe('toConfigOverrides', () => {
  it('gives a dotted path to each value, as TOML', () => {
    const overrides = toConfigOverrides({
      developer_instructions: 'Say "hi".',
      features: { apps: false, network_proxy: { enabled: true } },
      model_context_window: 1000,
      shell_environment_policy: { exclude: ['A_KEY', 'B_KEY'] }
    });

    expect(overrides).toEqual([
      'developer_instructions="Say \\"hi\\"."',
      'features.apps=false',
      'features.network_proxy.enabled=true',
      'model_context_window=1000',
      'shell_environment_policy.exclude=["A_KEY", "B_KEY"]'
    ]);
  });

  it('keeps an empty table, and writes a table in a list inline, quoting the keys TOML would not take bare', () => {
    expect(toConfigOverrides({ mcp_servers: {}, rules: [{ 'a.b': 'allow', plain: 1 }] })).toEqual([
      'mcp_servers={}',
      'rules=[{"a.b" = "allow", plain = 1}]'
    ]);
  });

  it('refuses a number TOML cannot write, and a setting without a name', () => {
    expect(() => toConfigOverrides({ limit: Number.POSITIVE_INFINITY })).toThrow('limit');
    expect(() => toConfigOverrides({ '': true })).toThrow();
  });
});
