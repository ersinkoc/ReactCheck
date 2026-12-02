// Smoke test: the installed `react-check` / `reactcheck` bins work without a browser.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const pkg = require('@oxog/react-check/package.json');
const bin = join(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'react-check.cmd' : 'react-check'
);
const run = (...args) =>
  spawnSync(bin, args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const assert = (cond, message, result) => {
  if (!cond) {
    console.error(result?.stdout, result?.stderr);
    throw new Error(message);
  }
};

let r = run('--version');
assert(
  r.status === 0 && r.stdout.trim() === `@oxog/react-check v${pkg.version}`,
  `--version should print ${pkg.version}`,
  r
);

r = run('--help');
assert(
  r.status === 0 &&
    r.stdout.includes('react-check detect [path]') &&
    r.stdout.includes('Exit codes'),
  '--help should document commands and exit codes',
  r
);

r = run('localhost:3000', '--no-such-flag');
assert(
  r.status === 2 && r.stderr.includes('Unknown option: --no-such-flag'),
  'unknown flags must exit 2',
  r
);

const dir = mkdtempSync(join(tmpdir(), 'react-check-smoke-'));
writeFileSync(
  join(dir, 'package.json'),
  JSON.stringify({ dependencies: { next: '^14.2.0', react: '^18.3.1' } })
);
mkdirSync(join(dir, 'app'));
r = run('detect', dir, '--json');
assert(r.status === 0, 'detect should exit 0', r);
const info = JSON.parse(r.stdout);
assert(
  info.name === 'next' && info.features.includes('app-router'),
  'detect should find Next.js app router',
  r
);

r = run('detect', join(dir, 'missing'));
assert(r.status === 2, 'detect without package.json should exit 2', r);

const report = {
  version: pkg.version,
  generated: new Date().toISOString(),
  session: {
    url: 'http://localhost:3000',
    duration: 1000,
    timestamp: new Date().toISOString(),
    id: 'scan_smoke',
  },
  summary: {
    totalComponents: 1,
    totalRenders: 2,
    criticalIssues: 0,
    warnings: 0,
    healthy: 1,
    avgFps: 60,
    minFps: 60,
    unnecessaryRenders: 1,
  },
  components: [
    {
      name: 'App',
      renders: 2,
      expectedRenders: 1,
      avgRenderTime: 1,
      maxRenderTime: 1,
      minRenderTime: 1,
      totalRenderTime: 2,
      unnecessary: 1,
      severity: 'healthy',
      chain: [],
      fixes: [],
      parent: null,
    },
  ],
  chains: [],
  suggestions: [],
};
writeFileSync(join(dir, 'scan.json'), JSON.stringify(report));
r = run('report', join(dir, 'scan.json'), '--format', 'html,md', '--output', join(dir, 'out'));
assert(r.status === 0, 'report should exit 0', r);
const files = readdirSync(join(dir, 'out')).sort();
assert(
  files.join() === 'scan.html,scan.md',
  `report should write scan.html and scan.md, got ${files}`,
  r
);
assert(
  readFileSync(join(dir, 'out', 'scan.html'), 'utf8').includes('App'),
  'HTML report should list components',
  r
);

rmSync(dir, { recursive: true, force: true });
console.log('CLI smoke ok');
