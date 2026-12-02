// Smoke test: the library entries load in plain Node.js (no window), share one copy of
// their classes across subpaths, and the browser injection bundle ships with the package.
import * as main from '@oxog/react-check';
import * as scannerEntry from '@oxog/react-check/scanner';
import * as chainEntry from '@oxog/react-check/chain';
import * as fixEntry from '@oxog/react-check/fix';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cjs = require('@oxog/react-check');
const pkg = require('@oxog/react-check/package.json');
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

assert(typeof globalThis.window === 'undefined', 'test must run without window');
assert(
  main.VERSION === pkg.version && cjs.VERSION === pkg.version,
  'VERSION must equal package.json'
);
assert(
  main.Scanner === scannerEntry.Scanner,
  'ESM: Scanner must be the same class in "." and "/scanner"'
);
assert(
  main.ChainAnalyzer === chainEntry.ChainAnalyzer,
  'ESM: ChainAnalyzer identity across entries'
);
assert(main.FixSuggester === fixEntry.FixSuggester, 'ESM: FixSuggester identity across entries');
assert(
  cjs.Scanner === require('@oxog/react-check/scanner').Scanner,
  'CJS: Scanner identity across entries'
);
assert(globalThis.__REACTCHECK__ === undefined, 'importing must not install the browser injector');

const scanner = main.createScanner({
  thresholds: { warning: 2, critical: 4 },
  exclude: ['Debug*'],
});
scanner.start();
for (let i = 0; i < 5; i++) {
  for (const name of ['App', 'DebugPanel']) {
    scanner.addRender({
      componentName: name,
      renderCount: 1,
      renderTime: 1,
      phase: 'update',
      necessary: false,
      timestamp: Date.now(),
    });
  }
}
scanner.stop();
const snapshot = scanner.getSnapshot();
assert(
  snapshot.length === 1 && snapshot[0].name === 'App' && snapshot[0].severity === 'critical',
  'createScanner should honour thresholds and exclude'
);

const script = await main.loadInjectionScript(3099);
const cjsScript = await cjs.loadInjectionScript(3099);
assert(
  script.startsWith('window.__REACTCHECK_PORT__ = 3099;') && script.length > 10000,
  'ESM loadInjectionScript should find the bundle'
);
assert(cjsScript === script, 'CJS loadInjectionScript should find the same bundle');

console.log('library smoke ok');
