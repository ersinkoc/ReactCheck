import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { DocsSidebar, type SidebarSection } from '@/components/layout';
import { CodeBlock, IDEWindow } from '@/components/code';
import { Code2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const sidebarSections: SidebarSection[] = [
  {
    title: 'Getting Started',
    items: [
      { name: 'Installation', href: '#installation' },
      { name: 'Quick Start', href: '#quick-start' },
    ],
  },
  {
    title: 'Core API',
    items: [
      { name: 'createScanner()', href: '#create-scanner' },
      { name: 'Scanner Methods', href: '#scanner-methods' },
      { name: 'Scanner Events', href: '#scanner-events' },
      { name: 'quickScan()', href: '#quick-scan' },
    ],
  },
  {
    title: 'Types',
    items: [
      { name: 'RenderInfo', href: '#render-info' },
      { name: 'ComponentStats', href: '#component-stats' },
      { name: 'RenderChainInfo', href: '#render-chain' },
      { name: 'FixSuggestion', href: '#fix-suggestion' },
    ],
  },
  {
    title: 'Utilities',
    items: [
      { name: 'Reports', href: '#reports' },
      { name: 'detectFramework()', href: '#detect-framework' },
      { name: 'Custom Browser Flow', href: '#custom-flow' },
    ],
  },
];

const quickStartCode = `import { createScanner } from '@oxog/react-check';

const scanner = createScanner({
  thresholds: { warning: 20, critical: 50 },
  exclude: ['*Provider'], // component-name patterns: * and ?
});

scanner.on('render', (info) => {
  console.log(\`\${info.componentName} rendered (#\${info.renderCount})\`);
});

scanner.start();

// The CLI and quickScan() feed renders from the browser.
// You can also feed RenderInfo objects yourself:
for (let i = 1; i <= 12; i++) {
  scanner.addRender({
    componentName: 'ProductCard',
    renderCount: i,
    renderTime: 0.4,
    phase: i === 1 ? 'mount' : 'update',
    necessary: i === 1, // props and state unchanged after the mount
    timestamp: Date.now(),
  });
}

scanner.stop();

const [card] = scanner.getSnapshot();
console.log(card.name, card.renders, card.unnecessary, card.severity);
// ProductCard 12 11 healthy
console.log(scanner.getSuggestions().map((s) => s.fix));
// [ 'React.memo' ]`;

const scannerOptionsCode = `function createScanner(options?: {
  thresholds?: {
    critical?: number; // render count for critical (default 50)
    warning?: number;  // render count for warning (default 20)
    fps?: number;      // FPS threshold for 'fps-drop' (default 30)
  };
  include?: string[];  // component-name patterns (* and ?)
  exclude?: string[];
}): Scanner;`;

const eventsCode = `import { createScanner } from '@oxog/react-check';

const scanner = createScanner({ thresholds: { warning: 2, critical: 4 } });

scanner.on('severityChange', ({ component, from, to }) => {
  console.log(\`\${component}: \${from} -> \${to}\`);
});

scanner.on('fix', (suggestion) => {
  console.log(\`\${suggestion.componentName}: \${suggestion.fix}\`);
});

scanner.on('chain', (chain) => {
  console.log(\`chain: \${chain.chain.join(' -> ')}\`);
});

scanner.start();
for (let i = 1; i <= 4; i++) {
  const timestamp = Date.now();
  scanner.addRender({ componentName: 'List', renderCount: i, renderTime: 1, phase: i === 1 ? 'mount' : 'update', necessary: true, changedState: ['items'], timestamp });
  // Passing the parent name enables render-chain detection
  scanner.addRender({ componentName: 'Row', renderCount: i, renderTime: 1, phase: i === 1 ? 'mount' : 'update', necessary: i === 1, timestamp }, 'List');
}
scanner.stop();

// Output:
// chain: List -> Row
// List: healthy -> warning
// Row: healthy -> warning
// List: warning -> critical
// Row: warning -> critical`;

const quickScanOptionsCode = `interface QuickScanOptions {
  duration?: number;
  headless?: boolean;
  output?: string;
  formats?: Array<'html' | 'json' | 'md'>;
  thresholds?: { critical?: number; warning?: number; fps?: number };
  include?: string[];
  exclude?: string[];
  port?: number;
  browserArgs?: string[];
}`;

const quickScanCode = `import { quickScan, ReactCheckError } from '@oxog/react-check';

try {
  const report = await quickScan('http://localhost:3000', {
    duration: 10_000,          // milliseconds
    headless: true,            // default
    output: './reactcheck-reports',
    formats: ['html', 'json'], // written only when output is set
  });

  const { criticalIssues, warnings, totalRenders } = report.summary;
  console.log(\`\${totalRenders} renders, \${criticalIssues} critical, \${warnings} warnings\`);

  for (const component of report.components) {
    if (component.severity === 'critical') {
      console.log(\`\${component.name}: \${component.renders} renders\`);
    }
  }
} catch (error) {
  if (error instanceof ReactCheckError) {
    // BROWSER_LAUNCH_FAILED or REACT_NOT_FOUND
    console.error(error.code, error.message);
  }
  process.exitCode = 2;
}`;

const renderInfoCode = `interface RenderInfo {
  componentName: string;
  renderCount: number;        // renders of this component so far
  renderTime: number;         // ms (actualDuration when React profiling is on)
  phase: 'mount' | 'update';
  necessary: boolean;         // false when props and state did not change
  timestamp: number;
  instanceId?: string;
  changedProps?: string[];
  changedState?: string[];
}`;

const componentStatsCode = `interface ComponentStats {
  name: string;
  renders: number;
  expectedRenders: number;
  avgRenderTime: number;
  maxRenderTime: number;
  minRenderTime: number;
  totalRenderTime: number;
  unnecessary: number;
  severity: 'critical' | 'warning' | 'info' | 'healthy';
  chain: string[];
  fixes: FixSuggestion[];
  firstRender: number;
  lastRender: number;
  propsChanged: boolean;
  stateChanged: boolean;
  parent?: string;
}`;

const renderChainCode = `interface RenderChainInfo {
  trigger: string;             // component that started the cascade
  chain: string[];             // components in render order
  depth: number;
  totalRenders: number;
  rootCause: string;
  timestamp: number;
  isContextTriggered: boolean;
}`;

const fixSuggestionCode = `interface FixSuggestion {
  componentName: string;
  severity: 'critical' | 'warning' | 'info';
  issue: string;
  cause: string;
  fix: FixType;
  codeBefore: string;
  codeAfter: string;
  explanation: string;
  impact?: string;
}

type FixType =
  | 'React.memo'
  | 'useMemo'
  | 'useCallback'
  | 'context-split'
  | 'state-colocation'
  | 'component-extraction';`;

const summaryCode = `interface SessionSummary {
  totalComponents: number;
  totalRenders: number;
  criticalIssues: number;
  warnings: number;
  healthy: number;
  avgFps: number;
  minFps: number;
  unnecessaryRenders: number;
}`;

const reportsCode = `import { readFile } from 'node:fs/promises';
import {
  parseJSONReport,
  validateJSONReport,
  generateReport,
  saveReport,
} from '@oxog/react-check';

// A JSON report written by \`react-check --format json\` or quickScan()
const json = await readFile('./reactcheck-reports/reactcheck-report-123.json', 'utf8');
const report = parseJSONReport(json);

const errors = validateJSONReport(report);
if (errors.length > 0) throw new Error(errors.join('\\n'));

// 'html' | 'json' | 'md'
const markdown = generateReport(report, 'md');
console.log(markdown.split('\\n')[0]); // # ReactCheck Report

// Writes ./reports/<name>.html and returns the path
const file = await saveReport(report, 'html', './reports', 'performance');
console.log(file); // reports/performance.html`;

const detectCode = `import { detectFramework } from '@oxog/react-check';

const framework = await detectFramework('./package.json');
if (framework) {
  console.log(framework.name, framework.version); // e.g. "next 14.2.3"
  console.log(framework.features);                // e.g. [ 'app-router' ]
  console.log(framework.tips[0]);
}`;

const customFlowCode = `import {
  createScanner,
  WebSocketServer,
  handleBrowserMessages,
  BrowserLauncher,
  loadInjectionScript,
} from '@oxog/react-check';

const scanner = createScanner({ thresholds: { warning: 20, critical: 50 } });

// 1. WebSocket server that receives renders from the injected script
const ws = new WebSocketServer(0); // 0 = any free port
await ws.start();
ws.on('connection', (client) => {
  handleBrowserMessages(client, (message) => {
    if (message.type === 'ready') client.send(JSON.stringify({ type: 'start' }));
    if (message.type === 'render') scanner.addRender(message.payload);
    if (message.type === 'fps') scanner.recordFps(message.payload);
  });
});
scanner.start();

// 2. Chrome (via Puppeteer) with the ReactCheck script injected before the page loads
const browser = new BrowserLauncher({
  url: 'http://localhost:3000',
  headless: true,
  wsPort: ws.getPort(),
});
browser.setInjectionScript(await loadInjectionScript(ws.getPort()));
await browser.launch();

// 3. Drive the page with the Puppeteer API
const page = browser.getPage();
if (!page) throw new Error('page not available');
await page.click('[data-testid="add-to-cart"]');
await page.type('[data-testid="search"]', 'react');
await new Promise((resolve) => setTimeout(resolve, 2000));

// 4. Stop and inspect the results
await browser.close();
await ws.stop();
scanner.stop();

for (const c of scanner.getTopProblems(5)) {
  console.log(\`\${c.name}: \${c.renders} renders (\${c.unnecessary} unnecessary, \${c.severity})\`);
}`;

export function APIPage() {
  return (
    <div className="pt-16">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex gap-12">
          <DocsSidebar sections={sidebarSections} className="hidden lg:block" />

          <div className="flex-1 min-w-0 max-w-3xl">
            {/* Header */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-12"
            >
              <Badge variant="secondary" className="mb-4">
                <Code2 className="w-3 h-3 mr-1" />
                API Reference
              </Badge>
              <h1 className="text-4xl font-bold mb-4">Programmatic API</h1>
              <p className="text-xl text-muted-foreground">
                Integrate ReactCheck into your build tools, test suites, and custom workflows.
              </p>
            </motion.div>

            {/* Installation */}
            <section id="installation" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Installation</h2>
              <CodeBlock
                code="npm install -D @oxog/react-check puppeteer"
                language="bash"
                showLineNumbers={false}
              />

              <div className="mt-4 p-4 rounded-lg bg-warning/10 border border-warning/20">
                <p className="text-sm">
                  <strong className="text-warning">Note:</strong> ESM and CommonJS builds with TypeScript types; importing the package has no side effects, so it is safe in Node.js, SSR and test runners. <code className="px-1 bg-card rounded">puppeteer</code> is an optional peer dependency, needed by <code className="px-1 bg-card rounded">quickScan()</code> and <code className="px-1 bg-card rounded">BrowserLauncher</code>. The package's declarations do not reference Puppeteer, so they type-check without it.
                </p>
              </div>
            </section>

            {/* Quick Start */}
            <section id="quick-start" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Quick Start</h2>
              <p className="text-muted-foreground mb-6">
                <code className="px-1 bg-card rounded">Scanner</code> aggregates render events (<code className="px-1 bg-card rounded">RenderInfo</code>) into per-component statistics, severities, render chains and fix suggestions. It runs in Node.js and does not open a browser by itself.
              </p>
              <IDEWindow
                files={[{
                  name: 'scan.ts',
                  language: 'typescript',
                  code: quickStartCode,
                }]}
                title="VS Code — scan.ts"
              />
            </section>

            {/* createScanner */}
            <section id="create-scanner" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">createScanner(options)</h2>
              <p className="text-muted-foreground mb-6">
                Creates a <code className="px-1 bg-card rounded">Scanner</code>. It is synchronous.
              </p>

              <h3 className="text-lg font-semibold mb-4">Signature</h3>
              <CodeBlock
                code={scannerOptionsCode}
                language="typescript"
                filename="createScanner"
              />

              <h3 className="text-lg font-semibold mt-8 mb-4">Example</h3>
              <CodeBlock
                code={`import { createScanner } from '@oxog/react-check';

const scanner = createScanner({
  thresholds: {
    warning: 10,  // renders before a component is a warning (default 20)
    critical: 30, // renders before it is critical (default 50)
    fps: 30,      // FPS below this emits 'fps-drop' (default 30)
  },
  include: ['Product*', 'Cart*'],
  exclude: ['*Provider', '*Context'],
});`}
                language="typescript"
                showLineNumbers={false}
              />
            </section>

            {/* Scanner Methods */}
            <section id="scanner-methods" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Scanner Methods</h2>

              <div className="space-y-6">
                {[
                  { name: 'scanner.start() / stop()', desc: 'Start or stop processing. stop() flushes pending renders.', code: 'scanner.start();\nscanner.stop();' },
                  { name: 'scanner.addRender(render, parent?)', desc: 'Feed a RenderInfo. The parent component name (argument, or render.parent which the browser script fills in) enables render-chain detection.', code: "scanner.addRender(renderInfo, 'ParentName');" },
                  { name: 'scanner.recordFps(fps)', desc: 'Record an FPS sample measured elsewhere (the browser script sends these).', code: 'scanner.recordFps(58);' },
                  { name: 'scanner.getSnapshot()', desc: 'ComponentStats[] for all components, sorted by severity.', code: 'const components = scanner.getSnapshot();' },
                  { name: 'scanner.getSummary()', desc: 'SessionSummary: totals, severity counts, FPS and unnecessary renders.', code: 'const summary = scanner.getSummary();' },
                  { name: 'scanner.getTopProblems(limit?)', desc: 'The worst components first.', code: 'const worst = scanner.getTopProblems(5);' },
                  { name: 'scanner.getSuggestions() / analyzeAll()', desc: 'Fix suggestions collected so far / re-run all rules on the current stats.', code: 'const fixes = scanner.getSuggestions();\nconst all = scanner.analyzeAll();' },
                  { name: 'scanner.reset()', desc: 'Clear all collected data.', code: 'scanner.reset();' },
                  { name: 'scanner.export()', desc: 'Stats, suggestions and config in one object.', code: 'const { stats, suggestions, config } = scanner.export();' },
                ].map((method) => (
                  <div key={method.name} className="p-4 rounded-lg bg-card border border-border">
                    <h4 className="font-semibold text-primary font-mono mb-2">{method.name}</h4>
                    <p className="text-sm text-muted-foreground mb-3">{method.desc}</p>
                    <code className="block px-3 py-2 bg-background rounded text-xs font-mono whitespace-pre">
                      {method.code}
                    </code>
                  </div>
                ))}
              </div>
            </section>

            {/* Scanner Events */}
            <section id="scanner-events" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Scanner Events</h2>
              <p className="text-muted-foreground mb-6">
                Subscribe with <code className="px-1 bg-card rounded">scanner.on(event, callback)</code> and remove listeners with <code className="px-1 bg-card rounded">scanner.off(event, callback)</code>.
              </p>

              <div className="rounded-lg border border-border overflow-hidden mb-6">
                <table className="w-full text-sm">
                  <thead className="bg-card">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Event</th>
                      <th className="text-left px-4 py-3 font-semibold">Payload</th>
                      <th className="text-left px-4 py-3 font-semibold">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { event: 'render', payload: 'RenderInfo', desc: 'Every render that passes include/exclude' },
                      { event: 'stats', payload: 'ComponentStats', desc: 'Updated stats of the rendered component' },
                      { event: 'severityChange', payload: '{ component, from, to }', desc: 'A component changed severity' },
                      { event: 'fix', payload: 'FixSuggestion', desc: 'A fix rule fired' },
                      { event: 'chain', payload: 'RenderChainInfo', desc: 'Render chain detected (needs parent names; browser scans include them)' },
                      { event: 'fps-drop', payload: 'number', desc: 'Recorded FPS below the fps threshold' },
                      { event: 'start / stop / reset', payload: 'void', desc: 'Lifecycle' },
                    ].map((row, i) => (
                      <tr key={row.event} className={i % 2 === 0 ? 'bg-background' : 'bg-card/50'}>
                        <td className="px-4 py-3 font-mono text-primary">{row.event}</td>
                        <td className="px-4 py-3 font-mono text-muted-foreground">{row.payload}</td>
                        <td className="px-4 py-3 text-muted-foreground">{row.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <CodeBlock
                code={eventsCode}
                language="typescript"
                filename="Event Handling"
              />
            </section>

            {/* quickScan */}
            <section id="quick-scan" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">quickScan(url, options)</h2>
              <p className="text-muted-foreground mb-6">
                Runs the same pipeline as the CLI: launches Chrome through Puppeteer, injects the browser script, records renders for <code className="px-1 bg-card rounded">duration</code> <strong>milliseconds</strong> and resolves to a <code className="px-1 bg-card rounded">SessionReport</code>. It throws a <code className="px-1 bg-card rounded">ReactCheckError</code> with code <code className="px-1 bg-card rounded">BROWSER_LAUNCH_FAILED</code> when Puppeteer or the page is unavailable and <code className="px-1 bg-card rounded">REACT_NOT_FOUND</code> when no React render was observed. It does not interact with the page; see <a href="#custom-flow" className="text-primary hover:underline">Custom Browser Flow</a> for that.
              </p>
              <CodeBlock
                code={quickScanOptionsCode}
                language="typescript"
                filename="QuickScanOptions"
              />
              <div className="mt-6">
                <CodeBlock
                  code={quickScanCode}
                  language="typescript"
                  filename="quick-scan.ts"
                />
              </div>
            </section>

            {/* RenderInfo */}
            <section id="render-info" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">RenderInfo</h2>
              <p className="text-muted-foreground mb-6">
                One render of one component, as sent by the browser script.
              </p>
              <CodeBlock
                code={renderInfoCode}
                language="typescript"
                filename="RenderInfo"
              />
            </section>

            {/* ComponentStats */}
            <section id="component-stats" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">ComponentStats</h2>
              <p className="text-muted-foreground mb-6">
                Aggregated statistics per component name (returned by <code className="px-1 bg-card rounded">getSnapshot()</code> and in <code className="px-1 bg-card rounded">report.components</code>). The report summary is a <code className="px-1 bg-card rounded">SessionSummary</code>.
              </p>
              <CodeBlock
                code={componentStatsCode}
                language="typescript"
                filename="ComponentStats"
              />
              <div className="mt-6">
                <CodeBlock
                  code={summaryCode}
                  language="typescript"
                  filename="SessionSummary"
                />
              </div>
            </section>

            {/* RenderChain */}
            <section id="render-chain" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">RenderChainInfo</h2>
              <p className="text-muted-foreground mb-6">
                A cascade of renders within a short time window, built from parent relationships passed to <code className="px-1 bg-card rounded">addRender(render, parent)</code> or <code className="px-1 bg-card rounded">setParent()</code>.
              </p>
              <CodeBlock
                code={renderChainCode}
                language="typescript"
                filename="RenderChainInfo"
              />
            </section>

            {/* FixSuggestion */}
            <section id="fix-suggestion" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">FixSuggestion</h2>
              <p className="text-muted-foreground mb-6">
                Produced by the six fix rules; see <Link to="/fixes" className="text-primary hover:underline">Fix Suggestions</Link>.
              </p>
              <CodeBlock
                code={fixSuggestionCode}
                language="typescript"
                filename="FixSuggestion"
              />
            </section>

            {/* Reports */}
            <section id="reports" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Reports</h2>
              <p className="text-muted-foreground mb-6">
                <code className="px-1 bg-card rounded">generateReport(report, format)</code> returns HTML, JSON or Markdown for a <code className="px-1 bg-card rounded">SessionReport</code>; <code className="px-1 bg-card rounded">saveReport()</code> writes one file and <code className="px-1 bg-card rounded">saveReports()</code> / <code className="px-1 bg-card rounded">createReportGenerator()</code> write several. <code className="px-1 bg-card rounded">generateHTMLReport</code>, <code className="px-1 bg-card rounded">generateJSONReport</code> and <code className="px-1 bg-card rounded">generateMarkdownReport</code> are exported too.
              </p>
              <CodeBlock
                code={reportsCode}
                language="typescript"
                filename="reports.ts"
              />
            </section>

            {/* detectFramework */}
            <section id="detect-framework" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">detectFramework(packageJsonPath?)</h2>
              <p className="text-muted-foreground mb-6">
                Detects Next.js, Remix, Vite, CRA or Gatsby from a <code className="px-1 bg-card rounded">package.json</code> (same as <code className="px-1 bg-card rounded">react-check detect</code>). Resolves to <code className="px-1 bg-card rounded">null</code> when the file cannot be read.
              </p>
              <CodeBlock
                code={detectCode}
                language="typescript"
                filename="detect.ts"
              />
            </section>

            {/* Custom flow */}
            <section id="custom-flow" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Custom Browser Flow</h2>
              <p className="text-muted-foreground mb-6">
                To click through your app while scanning, wire the building blocks yourself: a <code className="px-1 bg-card rounded">WebSocketServer</code> that receives renders, a <code className="px-1 bg-card rounded">BrowserLauncher</code> (Puppeteer) with the injection script, and a <code className="px-1 bg-card rounded">Scanner</code>. <code className="px-1 bg-card rounded">getPage()</code> returns the page typed as <code className="px-1 bg-card rounded">PuppeteerPageLike</code> (goto, click, type, evaluate, waitForSelector, screenshot and more); for Puppeteer's full <code className="px-1 bg-card rounded">Page</code> type write <code className="px-1 bg-card rounded">getPage&lt;import('puppeteer').Page&gt;()</code>.
              </p>
              <IDEWindow
                files={[{
                  name: 'custom-flow.ts',
                  language: 'typescript',
                  code: customFlowCode,
                }]}
                title="VS Code — custom-flow.ts"
              />
            </section>

            {/* Navigation */}
            <div className="flex justify-between items-center pt-8 border-t border-border">
              <Link to="/cli" className="text-primary hover:underline flex items-center gap-1">
                ← CLI Reference
              </Link>
              <Link to="/fixes" className="text-primary hover:underline flex items-center gap-1">
                Fix Suggestions <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
