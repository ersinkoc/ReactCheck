// The declarations must not need the optional peer dependency (puppeteer): type-check
// the installed archive again with it moved out of node_modules. skipLibCheck stays
// off, so a stray `import 'puppeteer'` in a .d.ts would fail with TS2307.
// Runs in the scratch project of scripts/check-package.mjs, which wrote types.mts
// and types.cts (every entry point, ESM and CommonJS resolution).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.OXOG_PACKAGE_ROOT;
if (!root) throw new Error('OXOG_PACKAGE_ROOT is not set (run through scripts/check-package.mjs)');
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const optionalPeers = Object.keys(manifest.peerDependenciesMeta ?? {}).filter(
  (name) => manifest.peerDependenciesMeta[name]?.optional
);
const parkedName = (name) => `parked-${name.replace('/', '__')}`;
const parked = optionalPeers.filter((name) => existsSync(join('node_modules', name)));
for (const name of parked) renameSync(join('node_modules', name), parkedName(name));
try {
  execFileSync(
    process.execPath,
    [
      join(root, 'node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--strict',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      '--verbatimModuleSyntax',
      '--skipLibCheck',
      'false',
      '--types',
      'node',
      '--typeRoots',
      join(root, 'node_modules/@types'),
      'types.mts',
      'types.cts',
    ],
    { stdio: 'inherit' }
  );
} finally {
  for (const name of parked) renameSync(parkedName(name), join('node_modules', name));
}
console.log(`types ok without optional peers (${optionalPeers.join(', ')})`);
