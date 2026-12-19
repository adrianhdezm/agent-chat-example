/** What the commands Codex runs are kept from, besides what its sandbox always keeps them from. */
export interface CodexPermissions {
  /** Files and folders they cannot read. */
  readonly privatePaths: readonly string[];
}

const PROFILE = 'cortex';

/** A table on one line. As a setting like the others, the dots in a name would be taken for steps of the path to one. */
function toToml(entries: readonly (readonly [string, string])[]): string {
  return `{${entries.map(([key, value]) => `${JSON.stringify(key)}=${value}`).join(',')}}`;
}

/**
 * The permissions as `-c` overrides, for a profile of Codex's own sandbox. Commands write in the folder they start in and the temporary
 * ones, and read all but `privatePaths`. They have no network, and do not reach this machine's ports either.
 */
export function permissionOverrides({ privatePaths }: CodexPermissions): string[] {
  const files = toToml([
    [':root', '"read"'],
    [':tmpdir', '"write"'],
    [':slash_tmp', '"write"'],
    [':project_roots', toToml([['.', '"write"']])],
    ...privatePaths.map((path) => [path, '"none"'] as const)
  ]);
  return [`default_permissions="${PROFILE}"`, `permissions.${PROFILE}.filesystem=${files}`, `permissions.${PROFILE}.network.enabled=false`];
}
