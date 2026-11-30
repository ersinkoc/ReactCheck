/**
 * Browser injection script entry point.
 *
 * This file is bundled as an IIFE (`dist/browser-inject.global.js`) and
 * injected into target pages before React loads. It is intentionally NOT
 * re-exported from the package entry: importing it installs ReactCheck into the
 * current page. Library code should import from `./injector.js` instead.
 *
 * @packageDocumentation
 */

import { installReactCheck } from './injector.js';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  installReactCheck(window);
}
