const PROFILE = 'cortex';

/** A table on one line. Given to the SDK as settings, the dots in a name would be taken for steps of the path to one. */
function toToml(entries: readonly (readonly [string, string])[]): string {
  return `{${entries.map(([key, value]) => `${JSON.stringify(key)}=${value}`).join(',')}}`;
}

/**
 * What Codex's commands can do, as settings of its own sandbox. They write in the folder they start in and the temporary ones, and read
 * all but `privatePaths`. They reach these websites through its proxy, and nothing else: not this machine, so not this server either.
 *
 * The proxy is an experimental feature of Codex, and without it the list is ignored and everything can be reached. So a test tries all
 * this with the Codex that is installed.
 */
export function codexPermissions(websites: readonly string[], privatePaths: readonly string[]): string[] {
  const files = toToml([
    [':root', '"read"'],
    [':tmpdir', '"write"'],
    [':slash_tmp', '"write"'],
    [':project_roots', toToml([['.', '"write"']])],
    ...privatePaths.map((path) => [path, '"none"'] as const)
  ]);
  const network =
    websites.length === 0
      ? [`permissions.${PROFILE}.network.enabled=false`]
      : [
          'features.network_proxy.enabled=true',
          `permissions.${PROFILE}.network.enabled=true`,
          `permissions.${PROFILE}.network.domains=${toToml(websites.map((website) => [website, '"allow"']))}`
        ];
  return [`default_permissions="${PROFILE}"`, `permissions.${PROFILE}.filesystem=${files}`, ...network];
}
