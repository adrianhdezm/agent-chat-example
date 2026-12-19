// Writes the types of the app server's protocol to src/generated, from the Codex that is installed, so they are always that one's.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { findCodex } from '../src/codex-path.ts';

const out = path.join(import.meta.dirname, '..', 'src', 'generated');

/** The files under `folder`, at any depth. */
function filesIn(folder: string): string[] {
  const entries = readdirSync(folder, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? filesIn(full) : [full];
  });
}

/** Codex writes imports without extensions, which Node's resolution in this repo refuses: each gets the `.ts` of its file. */
function withExtensions(file: string): void {
  const source = readFileSync(file, 'utf8');
  const fixed = source.replace(/from "(\.{1,2}\/[^"]+)"/g, (_match, specifier: string) => {
    const target = path.resolve(path.dirname(file), specifier);
    const isFolder = existsSync(target) && statSync(target).isDirectory();
    return `from "${specifier}${isFolder ? '/index.ts' : '.ts'}"`;
  });
  writeFileSync(file, fixed);
}

rmSync(out, { recursive: true, force: true });
const { executablePath } = findCodex();
// With the experimental ones: the request that ends a command is one of them.
execFileSync(executablePath, ['app-server', 'generate-ts', '--experimental', '--out', out], { stdio: 'inherit' });
const generated = filesIn(out).filter((file) => file.endsWith('.ts'));
for (const file of generated) {
  withExtensions(file);
}
