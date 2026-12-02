// End-to-end smoke test: scans a small React 18 page with the installed CLI and with
// quickScan(), and compares the reported render counts with what React actually did.
// Needs Chrome: uses PUPPETEER_EXECUTABLE_PATH or a system Chrome; skipped otherwise.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const candidates = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chrome = candidates.find((p) => existsSync(p));
const root = process.env.PACKAGE_ROOT;
const umd = root && join(root, 'node_modules', 'react', 'umd', 'react.development.js');
if (!chrome || !umd || !existsSync(umd)) {
  console.log('e2e scan skipped (no Chrome or React UMD fixture available)');
  process.exit(0);
}
process.env.PUPPETEER_EXECUTABLE_PATH = chrome;

const page = `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>
<script src="/react.js"></script><script src="/react-dom.js"></script>
<script>
const h = React.createElement;
function Leaf(p) { return h('span', null, 'v' + p.v); }
function Static() { return h('p', null, 'static'); }
const MemoChild = React.memo(function MemoChild() { return h('i', null, 'memo'); });
function Idle() { return h('b', null, 'idle'); }
function Ticker() {
  const [n, setN] = React.useState(0);
  React.useEffect(() => { if (n < 30) { const t = setTimeout(() => setN(n + 1), 10); return () => clearTimeout(t); } }, [n]);
  return h('div', null, h(Leaf, { v: n }), h(Static), h(MemoChild));
}
function App() { return h('main', null, h(Ticker), h(Idle)); }
ReactDOM.createRoot(document.getElementById('root')).render(h(App));
</script></body></html>`;
const files = {
  '/': ['text/html', page],
  '/react.js': ['text/javascript', readFileSync(umd, 'utf8')],
  '/react-dom.js': [
    'text/javascript',
    readFileSync(
      join(root, 'node_modules', 'react-dom', 'umd', 'react-dom.development.js'),
      'utf8'
    ),
  ],
};
const server = createServer((req, res) => {
  const f = files[req.url];
  if (!f) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': f[0] });
  res.end(f[1]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const expected = { App: 1, Ticker: 31, Leaf: 31, Static: 31, MemoChild: 1, Idle: 1 };
const check = (components, label) => {
  const got = Object.fromEntries(components.map((c) => [c.name, c.renders]));
  for (const [name, renders] of Object.entries(expected)) {
    if (got[name] !== renders)
      throw new Error(
        `${label}: ${name} rendered ${renders}x but was reported ${got[name]}x (${JSON.stringify(got)})`
      );
  }
  const statik = components.find((c) => c.name === 'Static');
  if (statik.unnecessary !== 30)
    throw new Error(
      `${label}: Static should have 30 unnecessary renders, got ${statik.unnecessary}`
    );
};

// Ticker's state updates re-render Leaf and Static: the report must contain that chain
// and the parent of each child (1.3.0 always reported chains: [])
const checkChains = (report, label) => {
  const chain = report.chains.find((c) => c.chain.includes('Ticker') && c.chain.includes('Leaf'));
  if (!chain)
    throw new Error(
      `${label}: no Ticker -> Leaf render chain (${JSON.stringify(report.chains.slice(0, 3))})`
    );
  const leaf = report.components.find((c) => c.name === 'Leaf');
  if (leaf.parent !== 'Ticker')
    throw new Error(`${label}: Leaf parent should be Ticker, got ${leaf.parent}`);
};

// A free port for the CLI's WebSocket server (no fixed port: other processes may hold it)
const freePort = await new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on('error', reject);
  probe.listen(0, () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const out = mkdtempSync(join(tmpdir(), 'react-check-e2e-'));
try {
  const bin = join(process.cwd(), 'node_modules', '.bin', 'react-check');
  // Async spawn: this process serves the page, so it must not block while the CLI runs
  const r = await new Promise((resolve, reject) => {
    const child = spawn(
      bin,
      [
        url,
        '--silent',
        '--headless',
        '--duration',
        '3',
        '--port',
        String(freePort),
        '--format',
        'json',
        '--output',
        out,
      ],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.on('error', reject);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
  if (r.status !== 0) throw new Error(`scan exited ${r.status}\n${r.stdout}\n${r.stderr}`);
  const json = readdirSync(out).find((f) => f.endsWith('.json'));
  const cliReport = JSON.parse(readFileSync(join(out, json), 'utf8'));
  check(cliReport.components, 'CLI scan');
  checkChains(cliReport, 'CLI scan');
  if (!/React detected: 18\.\d+\.\d+/.test(r.stdout))
    throw new Error(`CLI scan did not report the React version:\n${r.stdout}`);

  const { quickScan } = await import('@oxog/react-check');
  const report = await quickScan(url, { duration: 2500 });
  check(report.components, 'quickScan');
  checkChains(report, 'quickScan');
  console.log('e2e scan ok');
} finally {
  server.close();
  rmSync(out, { recursive: true, force: true });
}
