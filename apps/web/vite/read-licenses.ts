import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

import type { Licenses, PackageLicense } from '@cortex/protocol';

const run = promisify(execFile);

const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const REPO_ROOT = path.resolve(WEB_ROOT, '../..');

/** What both apps run, with what the packages of the repo they use do, and nothing that only builds or checks them. */
const LIST_LICENSES = ['--filter-prod=web...', '--filter-prod=server...', 'licenses', 'list', '--prod', '--json'];

/** Tools whose own code is in the client all the same: the components `shadcn` adds, and the base styles of Tailwind. */
const COPIED_FROM = ['shadcn', 'tailwindcss'];

const LICENSE_FILE = /^(licen[cs]e|copying|notice|third.?party)/i;

/** What pnpm lists: the packages under each license, with the folder of each version. */
const pnpmLicensesSchema = z.record(z.string(), z.array(z.object({ paths: z.array(z.string()) })));

const manifestSchema = z.object({ name: z.string(), version: z.string(), license: z.string().optional() });

async function readPackage(folder: string, listedAs?: string): Promise<PackageLicense> {
  const [manifest, entries] = await Promise.all([
    readFile(path.join(folder, 'package.json'), 'utf8'),
    readdir(folder, { withFileTypes: true })
  ]);
  const { name, version, license = null } = manifestSchema.parse(JSON.parse(manifest));
  const files = entries.filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name)).map((entry) => entry.name);
  const texts = await Promise.all(files.sort().map((file) => readFile(path.join(folder, file), 'utf8')));
  return {
    name,
    version,
    // pnpm also reads the older ways to say it, and calls it Unknown when the package only points to its terms.
    // The case of a license's name says nothing, so one is written alike for all.
    license: listedAs === 'Unknown' ? null : ((listedAs ?? license)?.replace(/^apache-/i, 'Apache-') ?? null),
    text: texts.length === 0 ? null : texts.map((text) => text.trim()).join('\n\n')
  };
}

/** The licenses of all that Cortex runs, as installed, by the name of the package. */
export async function readLicenses(): Promise<Licenses> {
  // On Windows pnpm is a script, which only a shell runs. Nothing in the command comes from outside.
  const listing = run('pnpm', LIST_LICENSES, { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' });
  const [cortex, { stdout }] = await Promise.all([readFile(path.join(REPO_ROOT, 'LICENSE'), 'utf8'), listing]);
  const listed = pnpmLicensesSchema.parse(JSON.parse(stdout));
  const packages = await Promise.all([
    ...COPIED_FROM.map((name) => readPackage(path.join(WEB_ROOT, 'node_modules', name))),
    ...Object.entries(listed).flatMap(([license, found]) =>
      found.flatMap(({ paths }) => paths.map((folder) => readPackage(folder, license)))
    )
  ]);
  // A version is installed once for each set of peers it is used with.
  const byId = new Map(packages.map((one) => [`${one.name}@${one.version}`, one]));
  const inOrder = [...byId.values()].sort(
    (one, other) => one.name.localeCompare(other.name, 'en') || one.version.localeCompare(other.version, 'en')
  );
  return { cortex: cortex.trim(), packages: inOrder };
}
