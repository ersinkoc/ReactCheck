/**
 * Locates Puppeteer (an optional peer dependency). Puppeteer is resolved next
 * to the installed package first and then from ReactCheck's own install
 * directory, where the CLI installs it on demand. Resolving from a fixed
 * directory (instead of the current working directory) is what makes an
 * on-demand install usable by `npx` runs, whose package lives in the npx cache.
 * @packageDocumentation
 */

import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The part of the Puppeteer module ReactCheck uses */
export interface PuppeteerModuleLike {
  /** Launch a browser */
  launch(options?: Record<string, unknown>): Promise<unknown>;
}

/**
 * Directory the CLI installs Puppeteer into when it is missing:
 * `$REACTCHECK_PUPPETEER_DIR`, else `<cache>/react-check/puppeteer` where cache is
 * `%LOCALAPPDATA%` on Windows and `$XDG_CACHE_HOME` or `~/.cache` elsewhere.
 * @param env - Environment variables
 * @param platform - Node.js platform name
 * @param home - Home directory
 * @returns Absolute directory path
 */
export function getPuppeteerInstallDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir()
): string {
  const explicit = env['REACTCHECK_PUPPETEER_DIR'];
  if (explicit !== undefined && explicit !== '') return explicit;
  const cacheRoot =
    platform === 'win32'
      ? env['LOCALAPPDATA'] !== undefined && env['LOCALAPPDATA'] !== ''
        ? env['LOCALAPPDATA']
        : join(home, 'AppData', 'Local')
      : env['XDG_CACHE_HOME'] !== undefined && env['XDG_CACHE_HOME'] !== ''
        ? env['XDG_CACHE_HOME']
        : join(home, '.cache');
  return join(cacheRoot, 'react-check', 'puppeteer');
}

/**
 * Pick the Puppeteer API object out of an ESM namespace or CommonJS exports
 * @param loaded - Imported/required module
 * @returns The module, or null when it does not look like Puppeteer
 */
function toPuppeteer(loaded: unknown): PuppeteerModuleLike | null {
  const candidates = [
    (loaded as { default?: unknown } | null)?.default,
    loaded,
    (loaded as { default?: { default?: unknown } } | null)?.default?.default,
  ];
  for (const candidate of candidates) {
    if (
      candidate !== null &&
      typeof candidate === 'object' &&
      typeof (candidate as { launch?: unknown }).launch === 'function'
    ) {
      return candidate as PuppeteerModuleLike;
    }
  }
  return null;
}

/**
 * Load Puppeteer from the normal module resolution of this package, or from
 * {@link getPuppeteerInstallDir}
 * @param installDir - Fallback directory (defaults to getPuppeteerInstallDir())
 * @returns The Puppeteer module, or null when it is not installed
 */
export async function loadPuppeteer(
  installDir: string = getPuppeteerInstallDir()
): Promise<PuppeteerModuleLike | null> {
  try {
    const found = toPuppeteer(await import('puppeteer'));
    if (found) return found;
  } catch {
    // not resolvable next to the package
  }

  try {
    const requireFromDir = createRequire(join(installDir, 'package.json'));
    return toPuppeteer(requireFromDir('puppeteer'));
  } catch {
    return null;
  }
}
