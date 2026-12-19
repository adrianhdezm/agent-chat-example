const PROFILE = 'cortex';

/** A table on one line. Given to the SDK as settings, the dots in a name would be taken for steps of the path to one. */
function toToml(entries: readonly (readonly [string, string])[]): string {
  return `{${entries.map(([key, value]) => `${JSON.stringify(key)}=${value}`).join(',')}}`;
}

/**
 * What Codex's commands can do, as settings of its own sandbox. They write in the folder they start in and the temporary ones, and read
 * all but `privatePaths`. They have no network: not this machine's either, so not this server. A test tries all this with the Codex that is
 * installed.
 */
export function codexPermissions(privatePaths: readonly string[]): string[] {
  const files = toToml([
    [':root', '"read"'],
    [':tmpdir', '"write"'],
    [':slash_tmp', '"write"'],
    [':project_roots', toToml([['.', '"write"']])],
    ...privatePaths.map((path) => [path, '"none"'] as const)
  ]);
  return [`default_permissions="${PROFILE}"`, `permissions.${PROFILE}.filesystem=${files}`, `permissions.${PROFILE}.network.enabled=false`];
}
