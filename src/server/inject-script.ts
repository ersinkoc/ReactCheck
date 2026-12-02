/**
 * Loads the bundled browser injection script (dist/browser-inject.global.js)
 * @packageDocumentation
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** File name of the IIFE bundle produced by the build */
export const INJECTION_SCRIPT_FILE = 'browser-inject.global.js';

/**
 * Candidate locations of the injection bundle, relative to this module. In the
 * published package every entry and shared chunk lives directly in `dist/`;
 * when running from source (tests) the bundle is in `../../dist/`.
 * @returns Absolute candidate paths
 */
export function getInjectionScriptCandidates(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [
    resolve(here, INJECTION_SCRIPT_FILE),
    resolve(here, '..', INJECTION_SCRIPT_FILE),
    resolve(here, '..', '..', 'dist', INJECTION_SCRIPT_FILE),
  ];
}

/**
 * Load the browser injection script and prepend the WebSocket port setting
 * @param wsPort - Port of the CLI WebSocket server the page should connect to
 * @returns Script source ready for `evaluateOnNewDocument` or a `<script>` tag
 * @throws Error when the bundle cannot be found (broken installation)
 */
export async function loadInjectionScript(wsPort: number): Promise<string> {
  const port = Math.trunc(Number(wsPort));
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError(`Invalid WebSocket port: ${String(wsPort)}`);
  }

  for (const candidate of getInjectionScriptCandidates()) {
    try {
      const script = await readFile(candidate, 'utf8');
      return `window.__REACTCHECK_PORT__ = ${port};\n${script}`;
    } catch {
      // try next candidate
    }
  }

  throw new Error(
    `ReactCheck browser script (${INJECTION_SCRIPT_FILE}) not found next to the installed package. ` +
      'Reinstall @oxog/react-check or run "npm run build" when working from source.'
  );
}
