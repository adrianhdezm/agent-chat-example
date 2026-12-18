import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/** The npm package of Codex's own build for each platform it ships one for, by the target it was built for. */
const PLATFORM_PACKAGES = {
  'linux-x64': ['@openai/codex-linux-x64', 'x86_64-unknown-linux-musl'],
  'linux-arm64': ['@openai/codex-linux-arm64', 'aarch64-unknown-linux-musl'],
  'android-x64': ['@openai/codex-linux-x64', 'x86_64-unknown-linux-musl'],
  'android-arm64': ['@openai/codex-linux-arm64', 'aarch64-unknown-linux-musl'],
  'darwin-x64': ['@openai/codex-darwin-x64', 'x86_64-apple-darwin'],
  'darwin-arm64': ['@openai/codex-darwin-arm64', 'aarch64-apple-darwin'],
  'win32-x64': ['@openai/codex-win32-x64', 'x86_64-pc-windows-msvc'],
  'win32-arm64': ['@openai/codex-win32-arm64', 'aarch64-pc-windows-msvc']
} as const;

/** Where the `codex` of this package is, and the folders of the programs it runs, such as `rg`, which go first in its `PATH`. */
export interface CodexInstall {
  readonly executablePath: string;
  readonly pathDirs: readonly string[];
}

function isPlatform(key: string): key is keyof typeof PLATFORM_PACKAGES {
  return key in PLATFORM_PACKAGES;
}

/**
 * The native `codex` that `@openai/codex` installed for this machine. Run directly rather than through its `codex.js`, so that it gets
 * the signals sent to it.
 */
export function findCodex(): CodexInstall {
  const key = `${process.platform}-${process.arch}`;
  if (!isPlatform(key)) {
    throw new Error(`Codex has no build for ${key}`);
  }
  const [platformPackage, target] = PLATFORM_PACKAGES[key];
  const codexPackage = createRequire(import.meta.url).resolve('@openai/codex/package.json');
  const vendor = path.join(path.dirname(createRequire(codexPackage).resolve(`${platformPackage}/package.json`)), 'vendor', target);
  const executablePath = path.join(vendor, 'bin', process.platform === 'win32' ? 'codex.exe' : 'codex');
  if (!existsSync(executablePath)) {
    throw new Error(`${platformPackage} has no codex at ${executablePath}: install it with its optional dependencies`);
  }
  const pathDirs = [path.join(vendor, 'codex-path')].filter((dir) => existsSync(dir));
  return { executablePath, pathDirs };
}
