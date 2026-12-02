// @vitest-environment happy-dom
/**
 * README examples, verbatim. Every ```typescript block of README.md is
 * reproduced below between `README` markers (imports omitted: they are hoisted
 * to the top of this file and point at the package source). Names the examples
 * take for granted (`config`, `handler`, `renderInfo`, ...) are declared just
 * before each block. The drift guard at the bottom fails when the README
 * changes without this file.
 *
 * - Run: the Scanner/ChainAnalyzer/FixSuggester examples; `installReactCheck`
 *   (fake WebSocket, fake fiber commits); `BrowserScanner` against real React 18
 *   rendering into happy-dom.
 * - The configuration file is loaded from the README text by the CLI's config
 *   loader and type-checked with checkJs in readme-config.test.ts (Node
 *   environment: happy-dom cannot import a file from disk).
 * - Type-checked only (wrapped in functions that are never called): `quickScan`
 *   (needs Puppeteer and Chrome) and the proxy example (listens on the fixed
 *   ports 3099 and 8080 and proxies to localhost:3000).
 * - The "Utility Functions" listing is not code (`detectFramework(packageJsonPath?)`);
 *   every name in it is checked to be an exported function.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as pkg from '../../src/index.js';
import {
  createScanner,
  quickScan,
  Scanner,
  ChainAnalyzer,
  FixSuggester,
  installReactCheck,
  BrowserScanner,
  ProxyServer,
  WebSocketServer,
  type RenderInfo,
  type ComponentStats,
} from '../../src/index.js';
import type { BrowserMessage, WindowWithReactDevTools } from '../../src/types.js';
import { FiberTag } from '../../src/core/fiber.js';
import { commit, makeFiber } from '../unit/browser/fiber-helpers.js';

const readmePath = resolve(process.cwd(), 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const blocks = [...readme.matchAll(/```(?:typescript|ts|tsx|js|javascript)\n([\s\S]*?)```/g)].map(
  (m) => m[1] as string
);

function captureLogs(): unknown[][] {
  const logs: unknown[][] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logs.push(args);
  });
  return logs;
}

function render(componentName: string, timestamp: number, extra: Partial<RenderInfo> = {}): RenderInfo {
  return {
    componentName,
    renderCount: 1,
    renderTime: 1,
    phase: 'update',
    necessary: false,
    timestamp,
    ...extra,
  };
}

/** The slice of the React 18 API the BrowserScanner example drives */
interface ReactApi {
  createElement(type: unknown, props?: object | null, ...children: unknown[]): unknown;
  memo<T>(component: T): T;
  useState<S>(initial: S): [S, (update: (previous: S) => S) => void];
}
interface ReactDomClientApi {
  createRoot(container: Element): { render(node: unknown): void; unmount(): void };
}
interface ReactDomApi {
  flushSync(fn: () => void): void;
}

/** Fake WebSocket that records sent messages (the CLI end of the connection) */
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = FakeWebSocket.CONNECTING;
  sent: BrowserMessage[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as BrowserMessage);
  }
  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }
  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
  receive(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('README examples', () => {
  it('Programmatic Usage', () => {
    const logs = captureLogs();
    // README:begin
    // Create a scanner instance
    const scanner = createScanner({
      thresholds: { critical: 50, warning: 20 },
      include: ['MyComponent*'], // glob patterns: * and ?
      exclude: ['DebugPanel'],
    });

    // Listen for render events
    scanner.on('render', (info) => {
      console.log(`${info.componentName} rendered in ${info.renderTime}ms`);
    });

    scanner.start();
    scanner.addRender({
      componentName: 'MyComponentList',
      renderCount: 1,
      renderTime: 2.4,
      phase: 'update',
      necessary: false,
      timestamp: Date.now(),
    });
    scanner.stop();

    console.log(scanner.getSnapshot()); // per-component stats, sorted by severity
    // README:end
    expect(logs[0]).toEqual(['MyComponentList rendered in 2.4ms']);
    const snapshot = logs[1]?.[0] as ComponentStats[];
    expect(snapshot.map((s) => s.name)).toEqual(['MyComponentList']);
    expect(snapshot[0]).toMatchObject({ renders: 1, unnecessary: 1 });

    // include/exclude patterns
    scanner.start();
    scanner.addRender(render('DebugPanel', Date.now()));
    scanner.addRender(render('OtherWidget', Date.now()));
    scanner.addRender(render('MyComponentItem', Date.now()));
    scanner.stop();
    expect(scanner.getSnapshot().map((s) => s.name).sort()).toEqual(['MyComponentItem', 'MyComponentList']);
  });

  it('Quick Scan API (type-checked only: needs Puppeteer and Chrome)', () => {
    async function quickScanExample() {
      // README:begin
      const report = await quickScan('http://localhost:3000', {
        duration: 30000,
        headless: true,
        output: './reports',
        formats: ['html', 'json'],
      });

      console.log(`Found ${report.summary.criticalIssues} critical issues`);
      // README:end
    }
    expect(typeof quickScanExample).toBe('function');
  });

  it('API Reference: Scanner', () => {
    const events: string[] = [];
    const handler = (...args: unknown[]) => {
      events.push(typeof args[0] === 'object' && args[0] !== null && 'componentName' in args[0] ? 'render' : 'other');
    };
    const config = { thresholds: { critical: 3, warning: 2 } };
    const renderInfo = render('Leaf', 1000);
    const parentName = 'Ticker';
    // README:begin
    const scanner = new Scanner(config);
    scanner.on('render', handler);
    scanner.on('chain', handler);
    scanner.on('fps-drop', handler);
    scanner.start();
    scanner.addRender(renderInfo, parentName); // the CLI forwards browser renders here
    scanner.stop();
    const components = scanner.getSnapshot();
    const summary = scanner.getSummary();
    const suggestions = scanner.getSuggestions(); // regenerated from the current stats
    const data = scanner.export(); // { stats, suggestions, config }
    // README:end
    expect(events).toEqual(['render']);
    expect(components.map((c) => c.name)).toEqual(['Leaf']);
    expect(summary.totalComponents).toBe(1);
    expect(suggestions).toEqual([]);
    expect(Object.keys(data).sort()).toEqual(['config', 'stats', 'suggestions']);
    expect('getReport' in scanner).toBe(false);

    // "regenerated from the current stats": enough unnecessary renders produce a memo suggestion
    scanner.start();
    for (let i = 1; i <= 12; i++) scanner.addRender(render('Leaf', 1000 + i * 100), parentName);
    scanner.stop();
    expect(scanner.getSuggestions().map((s) => s.componentName)).toContain('Leaf');
  });

  it('API Reference: ChainAnalyzer', () => {
    const logs = captureLogs();
    const renderInfo = render('Leaf', 1004);
    const parentName = 'Ticker';
    // README:begin
    const analyzer = new ChainAnalyzer({ windowSize: 16 });
    analyzer.on('chain', (chain) => console.log(chain.trigger, chain.chain.join(' -> ')));
    // README:end
    // Ticker (child of App) rendered 4 ms earlier, in the same 16 ms window
    analyzer.addRender(render('Ticker', 1000), 'App');
    // README:begin
    analyzer.addRender(renderInfo, parentName);
    const path = analyzer.getComponentChain('Leaf'); // e.g. ['App', 'Ticker', 'Leaf']
    // README:end
    expect(path).toEqual(['App', 'Ticker', 'Leaf']);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.[1]).toBe('Ticker -> Leaf');
  });

  it('API Reference: FixSuggester', () => {
    const scanner = new Scanner();
    scanner.start();
    for (let i = 0; i < 12; i++) scanner.addRender(render('Row', 1000 + i * 100));
    scanner.stop();
    const componentStats = scanner.getSnapshot()[0] as ComponentStats;
    // README:begin
    const suggester = new FixSuggester();
    const suggestions = suggester.analyze(componentStats);
    // README:end
    expect(suggestions.map((s) => s.componentName)).toEqual(suggestions.map(() => 'Row'));
    expect(suggestions.length).toBeGreaterThan(0);
  });

  it('Browser Integration: Manual Injection', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const win = window as unknown as WindowWithReactDevTools;
    expect(win.location.href).toMatch(/^http/);
    expect(win.__REACT_DEVTOOLS_GLOBAL_HOOK__).toBeUndefined();
    // README:begin
    // Must run before React loads; connects to a CLI started with --proxy or a scan
    const injector = installReactCheck(window);
    // README:end
    expect(injector).not.toBeNull();
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    expect(hook).toBeDefined();
    expect(FakeWebSocket.instances.map((ws) => ws.url)).toEqual(['ws://localhost:3099']);
    const ws = FakeWebSocket.instances[0] as FakeWebSocket;
    ws.open();
    ws.receive({ type: 'start' });

    // React commits reach the CLI
    const tree = {
      name: 'Root',
      tag: FiberTag.HostRoot,
      children: [{ name: 'App', children: [{ name: 'Child', props: { a: 1 } }] }],
    };
    let current = makeFiber(tree);
    hook?.onCommitFiberRoot(1, { current }, undefined);
    current = commit(current, new Set(['Child']), { Child: { a: 2 } });
    hook?.onCommitFiberRoot(1, { current }, undefined);
    vi.advanceTimersByTime(500);
    const renders = ws.sent.filter((m) => m.type === 'render').map((m) => m.payload.componentName);
    expect(renders).toEqual(['App', 'Child', 'Child']);
    expect(document.getElementById('reactcheck-overlay-host')).not.toBeNull();

    // README:begin
    // Later: restores the React DevTools hook, removes the overlay, stops reconnecting
    injector?.destroy();
    // README:end
    // React keeps a reference to the hook object, so it stays but no longer reports
    const sentBefore = ws.sent.length;
    current = commit(current, new Set(['Child']), { Child: { a: 3 } });
    hook?.onCommitFiberRoot(1, { current }, undefined);
    vi.advanceTimersByTime(500);
    expect(ws.sent).toHaveLength(sentBefore);
    expect(document.getElementById('reactcheck-overlay-host')).toBeNull();
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('Browser Integration: BrowserScanner with React 18', async () => {
    const logs = captureLogs();
    const win = window as unknown as WindowWithReactDevTools;
    // README:begin
    const scanner = new BrowserScanner({ exclude: ['DevTools*'] }, window);
    scanner.on('render', ({ render, element }) => {
      console.log(render.componentName, render.necessary ? '' : '(unnecessary)', element);
    });
    scanner.start(); // hooks into React; stop() unhooks
    // README:end
    // React reads the hook from the global object when react-dom loads
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    expect(hook).toBeDefined();
    (globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown }).__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;

    // Loaded only now, after the hook exists (the repo has no @types/react: React is not a dependency)
    const load = (id: string): Promise<unknown> => import(/* @vite-ignore */ id);
    const React = (await load('react')) as ReactApi;
    const { createRoot } = (await load('react-dom/client')) as ReactDomClientApi;
    const { flushSync } = (await load('react-dom')) as ReactDomApi;
    const h = React.createElement;
    let bump: () => void = () => {};
    function Leaf({ v }: { v: number }) {
      return h('span', null, String(v));
    }
    const Static = React.memo(function Static() {
      return h('i', null, 'static');
    });
    function DevToolsPanel() {
      return h('aside', null);
    }
    function Ticker() {
      const [count, setCount] = React.useState(0);
      bump = () => setCount((c) => c + 1);
      return h('div', null, h(Leaf, { v: count }), h(Static), h(DevToolsPanel));
    }
    function App() {
      return h('main', null, h(Ticker));
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      flushSync(() => root.render(h(App)));
      const mounted = logs.map((l) => l[0]);
      expect(mounted).toEqual(expect.arrayContaining(['App', 'Ticker', 'Leaf', 'Static']));
      expect(mounted).not.toContain('DevToolsPanel');

      logs.length = 0;
      flushSync(() => bump());
      // Only what rendered in this commit: not App (untouched) or Static (memo bail-out)
      expect(logs.map((l) => l[0]).sort()).toEqual(['Leaf', 'Ticker']);
      expect(logs.every((l) => l[1] === '' || l[1] === '(unnecessary)')).toBe(true);
      expect(logs.find((l) => l[0] === 'Leaf')?.[2]).toBeInstanceOf(window.HTMLElement);

      scanner.stop();
      logs.length = 0;
      flushSync(() => bump());
      expect(logs).toEqual([]);
    } finally {
      flushSync(() => root.unmount());
      container.remove();
      scanner.stop();
    }
  });

  it('Browser Integration: Proxy Server (type-checked only: fixed ports, proxies to localhost:3000)', () => {
    async function proxyExample() {
      // README:begin
      const wsServer = new WebSocketServer(3099);
      const proxy = new ProxyServer({
        target: 'http://localhost:3000',
        port: 8080,
        wsPort: 3099,
      });

      await wsServer.start();
      await proxy.start(); // serves the bundled browser script at /__reactcheck__/scanner.js

      // Open http://localhost:8080 in browser
      // README:end
    }
    expect(typeof proxyExample).toBe('function');
  });
});

describe('README API listing', () => {
  it('every function in "Utility Functions" is exported', () => {
    const listing = blocks.find((b) => b.startsWith('// Report generation')) as string;
    const names = [...listing.matchAll(/^(\w+)\(/gm)].map((m) => m[1] as string);
    expect(names).toEqual([
      'generateHTMLReport',
      'generateJSONReport',
      'generateMarkdownReport',
      'detectFramework',
      'detectFrameworkFromWindow',
      'getFrameworkTips',
      'formatDuration',
      'formatBytes',
      'formatPercent',
      'formatRenderTime',
    ]);
    for (const name of names) {
      expect(typeof (pkg as Record<string, unknown>)[name], name).toBe('function');
    }
  });
});

describe('README drift guard', () => {
  it('every README example is reproduced verbatim in this file', () => {
    const source = readFileSync(resolve(process.cwd(), 'tests/readme/readme-examples.test.ts'), 'utf8');
    const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
    const reproduced = [...source.matchAll(/\/\/ README:begin\n([\s\S]*?)\/\/ README:end/g)].map((m) =>
      normalize(m[1] as string)
    );
    // Blocks that are not reproduced, with the reason
    const notReproduced: Record<string, string> = {
      "import('@oxog/react-check').ReactCheckConfig":
        'a config file (`export default`): loaded and type-checked from the README text by readme-config.test.ts',
      '// Report generation': 'a signature listing, not code: checked by "README API listing"',
    };
    let checked = 0;
    for (const block of blocks) {
      if (Object.keys(notReproduced).some((marker) => block.includes(marker))) continue;
      const code = normalize(
        block
          .split('\n')
          .filter((line) => !line.startsWith('import '))
          .join('\n')
      );
      // The Manual Injection and ChainAnalyzer blocks are reproduced in two parts around the test's own lines
      const joined = reproduced.join(' ');
      expect(reproduced.includes(code) || joined.includes(code), code.slice(0, 60)).toBe(true);
      checked++;
    }
    expect(blocks).toHaveLength(10);
    expect(checked).toBe(8);
    expect(reproduced).toHaveLength(10);
  });
});
