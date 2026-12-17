import { GITHUB_HOST, splitRepositoryName, websiteSchema } from '@cortex/protocol';

/** What most work needs, each added at once. */
export const WEBSITE_GROUPS = [
  { name: 'GitHub', websites: ['github.com', '*.github.com', '*.githubusercontent.com'] },
  { name: 'npm', websites: ['registry.npmjs.org'] },
  { name: 'PyPI', websites: ['pypi.org', 'files.pythonhosted.org'] }
] as const;

const [GITHUB] = WEBSITE_GROUPS;

/** The GitHubs that repositories are on, each with the websites needed to push there and to open pull requests. */
export function gitHubsOf(repositories: readonly string[]): readonly { readonly name: string; readonly websites: readonly string[] }[] {
  const hosts = new Set(repositories.map((fullName) => splitRepositoryName(fullName).host));
  return [...hosts].map((host) => (host === GITHUB_HOST ? GITHUB : { name: host, websites: [host, `*.${host}`] }));
}

/** Adds the websites that are not there yet. */
export function addWebsites(websites: readonly string[], more: readonly string[]): readonly string[] {
  return [...new Set([...websites, ...more])];
}

export function hasWebsites(websites: readonly string[], wanted: readonly string[]): boolean {
  return wanted.every((website) => websites.includes(website));
}

/** The website that was typed, or what is wrong with it. */
export function readWebsite(address: string): { readonly website: string } | { readonly error: string } {
  const read = websiteSchema.safeParse(address);
  return read.success ? { website: read.data } : { error: read.error.issues[0]?.message ?? 'This is no website.' };
}
