import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

import type { Licenses, PackageLicense } from '@cortex/protocol';

const run = promisify(execFile);

const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const REPO_ROOT = path.resolve(WEB_ROOT, '../..');

/** Both apps with the packages of the repo they use, and nothing that only builds or checks them. */
const IN_PRODUCTION = ['--filter-prod=web...', '--filter-prod=server...', '--prod', '--json'];

/** Tools whose own code is in the client all the same: the components `shadcn` adds, and the base styles of Tailwind. */
const COPIED_FROM = ['shadcn', 'tailwindcss'];

/** Packages published without the text of their license: a file in `licenses/` has it, from their repository or their README. */
const MISSING_TEXTS: Readonly<Record<string, string>> = {
  '@openai/codex': 'openai-codex.txt',
  'drizzle-orm': 'drizzle.txt',
  'drizzle-zod': 'drizzle.txt',
  lru_map: 'lru_map.txt',
  standardwebhooks: 'standardwebhooks.txt'
};

const LICENSE_FILE = /^(licen[cs]e|copying|notice|third.?party)/i;

/** What `pnpm licenses list` answers: the packages under each license, with the folder of each version. */
const licensesListSchema = z.record(z.string(), z.array(z.object({ paths: z.array(z.string()) })));

/** What `pnpm list` answers: for each package of the repo, what it names itself. */
const dependencyListSchema = z.array(z.object({ dependencies: z.record(z.string(), z.object({ version: z.string() })).optional() }));

const manifestSchema = z.object({ name: z.string(), version: z.string(), license: z.string().optional() });

async function askPnpm(...command: readonly string[]): Promise<unknown> {
  // On Windows pnpm is a script, which only a shell runs. Nothing in the command comes from outside.
  const options = { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' };
  const { stdout } = await run('pnpm', [...command, ...IN_PRODUCTION], options);
  return JSON.parse(stdout);
}

async function readTexts(name: string, folder: string): Promise<string | null> {
  const entries = await readdir(folder, { withFileTypes: true });
  const found = entries.filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name)).map((entry) => path.join(folder, entry.name));
  const missing = MISSING_TEXTS[name];
  const files = found.length === 0 && missing !== undefined ? [path.join(import.meta.dirname, 'licenses', missing)] : found.sort();
  const texts = await Promise.all(files.map((file) => readFile(file, 'utf8')));
  return texts.length === 0 ? null : texts.map((text) => text.trim()).join('\n\n');
}

async function readPackage(folder: string, listedAs?: string): Promise<Omit<PackageLicense, 'isDirect'>> {
  const manifest = await readFile(path.join(folder, 'package.json'), 'utf8');
  const { name, version, license } = manifestSchema.parse(JSON.parse(manifest));
  const text = await readTexts(name, folder);
  // pnpm also reads the older ways to say it, and calls it Unknown when the package only points to its terms.
  const said = listedAs === 'Unknown' ? undefined : (listedAs ?? license);
  // The case of a license's name says nothing, so one is written alike for all.
  return { name, version, license: said?.replace(/^apache-/i, 'Apache-') ?? null, text };
}

/** The licenses of all that Cortex runs, as installed, by the name of the package. */
export async function readLicenses(): Promise<Licenses> {
  const [cortex, licensesList, dependencyList] = await Promise.all([
    readFile(path.join(REPO_ROOT, 'LICENSE'), 'utf8'),
    askPnpm('licenses', 'list'),
    askPnpm('list', '--depth=0')
  ]);
  const read = await Promise.all([
    ...COPIED_FROM.map((name) => readPackage(path.join(WEB_ROOT, 'node_modules', name))),
    ...Object.entries(licensesListSchema.parse(licensesList)).flatMap(([license, listed]) =>
      listed.flatMap(({ paths }) => paths.map((folder) => readPackage(folder, license)))
    )
  ]);
  const direct = new Set([
    ...COPIED_FROM,
    ...dependencyListSchema
      .parse(dependencyList)
      .flatMap(({ dependencies = {} }) => Object.entries(dependencies).map(([name, { version }]) => `${name}@${version}`))
  ]);
  // A version is installed once for each set of peers it is used with. Types are gone once the code runs.
  const byId = new Map(read.filter(({ name }) => !name.startsWith('@types/')).map((one) => [`${one.name}@${one.version}`, one]));
  const packages = [...byId]
    .map(([id, one]) => ({ ...one, isDirect: direct.has(id) || direct.has(one.name) }))
    .sort((one, other) => one.name.localeCompare(other.name, 'en') || one.version.localeCompare(other.version, 'en'));
  return { cortex: cortex.trim(), packages };
}
