import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { DocsSidebar, type SidebarSection } from '@/components/layout';
import { CodeBlock } from '@/components/code';
import { Terminal, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const sidebarSections: SidebarSection[] = [
  {
    title: 'Commands',
    items: [
      { name: 'Overview', href: '#overview' },
      { name: 'scan', href: '#scan' },
      { name: 'detect', href: '#detect' },
      { name: 'report', href: '#report' },
      { name: 'init', href: '#init' },
    ],
  },
  {
    title: 'Options',
    items: [
      { name: 'Output Formats', href: '#output-formats' },
      { name: 'Proxy Mode', href: '#proxy' },
      { name: 'WebUI Dashboard', href: '#webui' },
      { name: 'Browser Overlay', href: '#overlay' },
    ],
  },
  {
    title: 'Advanced',
    items: [
      { name: 'CI Integration', href: '#ci-integration' },
      { name: 'Exit Codes', href: '#exit-codes' },
    ],
  },
];

// Mirrors `react-check --help` (v1.3.2)
const optionsTable = [
  { flag: '--verbose', default: 'false', description: 'Include detailed output' },
  { flag: '--config, -c <path>', default: '-', description: 'Config file path' },
  { flag: '--proxy, -P', default: 'false', description: 'Start a proxy on --port + 1 for your own browser (no Puppeteer needed)' },
  { flag: '--silent, -s', default: 'false', description: 'No TUI, for CI/CD (combine with --headless and --duration)' },
  { flag: '--headless', default: 'false', description: 'Run the Puppeteer browser headless' },
  { flag: '--webui, -W', default: 'false', description: 'Serve the WebUI dashboard (replaces the TUI)' },
  { flag: '--webui-port <n>', default: '3199', description: 'WebUI dashboard port' },
  { flag: '--report, -r', default: 'false', description: 'Write reports (implied by --format / --output)' },
  { flag: '--format, -f <list>', default: 'all', description: 'html, json, md, all or a comma-separated list' },
  { flag: '--output, -o <dir>', default: './reactcheck-reports', description: 'Report output directory' },
  { flag: '--fix', default: 'false', description: 'Print fix suggestions after the scan' },
  { flag: '--threshold-warning <n>', default: '20', description: 'Render count for warning severity' },
  { flag: '--threshold-critical <n>', default: '50', description: 'Render count for critical severity' },
  { flag: '--fps-threshold <n>', default: '30', description: 'FPS drop threshold' },
  { flag: '--port, -p <n>', default: '3099', description: 'WebSocket server port' },
  { flag: '--duration, -d <s>', default: '-', description: 'Stop after this many seconds (otherwise q / Ctrl+C)' },
];

const exitCodes = [
  { code: '0', color: 'text-healthy', meaning: 'Scan finished without critical issues' },
  { code: '1', color: 'text-warning', meaning: 'Scan finished and found critical issues' },
  { code: '2', color: 'text-critical', meaning: 'Invalid usage, or the scan could not run (browser, port or page problems)' },
];

export function CLIPage() {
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
                <Terminal className="w-3 h-3 mr-1" />
                CLI Reference
              </Badge>
              <h1 className="text-4xl font-bold mb-4">Command Line Interface</h1>
              <p className="text-xl text-muted-foreground">
                Complete reference for all ReactCheck CLI commands, options, and flags.
              </p>
            </motion.div>

            {/* Overview */}
            <section id="overview" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Overview</h2>
              <CodeBlock
                code={`react-check <url> [options]     Scan a React application
react-check scan <url>          Same as above
react-check detect [path]       Detect the React framework of a project
react-check report <file.json>  Re-generate reports from a JSON report
react-check init                Create default config file
react-check help                Show help (also -h, --help)
react-check version             Show version (also -v, --version)`}
                language="bash"
                filename="Basic Usage"
                showLineNumbers={false}
              />

              <div className="mt-4 p-4 rounded-lg bg-primary/10 border border-primary/20">
                <p className="text-sm">
                  <strong className="text-primary">Tip:</strong> You can also use <code className="px-1 bg-card rounded">reactcheck</code> as an alias for <code className="px-1 bg-card rounded">react-check</code>.
                </p>
              </div>
            </section>

            {/* Scan Command */}
            <section id="scan" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <span className="text-healthy">$</span> scan
              </h2>
              <p className="text-muted-foreground mb-6">
                The default command. Opens the URL in Chrome (through Puppeteer), records renders and shows an interactive TUI. A URL without a scheme gets <code className="px-1 bg-card rounded">http://</code>. Without a URL in an interactive terminal a setup wizard starts. Unknown options and unknown commands are rejected with exit code 2 (<code className="px-1 bg-card rounded">react-check watch http://localhost:3000</code> is an error, not a scan of <code className="px-1 bg-card rounded">http://watch</code>). There are no <code className="px-1 bg-card rounded">--tui</code> or <code className="px-1 bg-card rounded">--watch</code> flags: the TUI starts automatically in an interactive terminal, and without <code className="px-1 bg-card rounded">--duration</code> a scan runs until you quit.
              </p>

              <CodeBlock
                code={`# Basic scan
npx @oxog/react-check scan http://localhost:3000

# Scan is the default command, so this also works:
npx @oxog/react-check http://localhost:3000

# With options (durations are in seconds)
npx @oxog/react-check scan http://localhost:3000 --duration 60 --threshold-warning 30

# Print fix suggestions and write HTML + JSON reports
npx @oxog/react-check http://localhost:3000 --fix --format html,json --output ./reports`}
                language="bash"
                showLineNumbers={false}
              />

              <h3 className="text-lg font-semibold mt-8 mb-4">Options</h3>
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-card">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Flag</th>
                      <th className="text-left px-4 py-3 font-semibold">Default</th>
                      <th className="text-left px-4 py-3 font-semibold">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {optionsTable.map((row, i) => (
                      <tr key={row.flag} className={i % 2 === 0 ? 'bg-background' : 'bg-card/50'}>
                        <td className="px-4 py-3 font-mono text-primary">{row.flag}</td>
                        <td className="px-4 py-3 text-muted-foreground">{row.default}</td>
                        <td className="px-4 py-3 text-muted-foreground">{row.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 className="text-lg font-semibold mt-8 mb-4">Keyboard Controls</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { key: 'j/k', action: 'Navigate list' },
                  { key: '↑↓', action: 'Navigate list' },
                  { key: 'Enter', action: 'View details' },
                  { key: 'Esc', action: 'Go back' },
                  { key: 'f', action: 'Show fixes' },
                  { key: 'c', action: 'Render chains' },
                  { key: 'o', action: 'Toggle overlay' },
                  { key: 'r', action: 'Generate report' },
                  { key: 'p', action: 'Pause/Resume' },
                  { key: 'q', action: 'Quit' },
                ].map((item) => (
                  <div key={item.key} className="p-3 rounded-lg bg-card border border-border text-center">
                    <kbd className="px-2 py-1 bg-muted rounded text-sm font-mono">{item.key}</kbd>
                    <p className="text-xs text-muted-foreground mt-2">{item.action}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Detect Command */}
            <section id="detect" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <span className="text-healthy">$</span> detect
              </h2>
              <p className="text-muted-foreground mb-6">
                Reads a project's <code className="px-1 bg-card rounded">package.json</code> (directory or file path, default <code className="px-1 bg-card rounded">.</code>) and prints the detected framework (Next.js, Remix, Vite, CRA, Gatsby), its features and framework-specific tips. No browser is needed.
              </p>

              <CodeBlock
                code={`npx @oxog/react-check detect ./my-app

# Machine-readable output
npx @oxog/react-check detect ./my-app --json`}
                language="bash"
                showLineNumbers={false}
              />
            </section>

            {/* Report Command */}
            <section id="report" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <span className="text-healthy">$</span> report
              </h2>
              <p className="text-muted-foreground mb-6">
                Re-generates HTML, JSON or Markdown reports from a JSON report written by an earlier scan. It does not scan.
              </p>

              <CodeBlock
                code={`npx @oxog/react-check report ./reactcheck-reports/reactcheck-report-123.json --format html,md --output ./reports`}
                language="bash"
                showLineNumbers={false}
              />
            </section>

            {/* Init Command */}
            <section id="init" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <span className="text-healthy">$</span> init
              </h2>
              <p className="text-muted-foreground mb-6">
                Writes a commented <code className="px-1 bg-card rounded">reactcheck.config.js</code> with the default thresholds, report settings and rule ids. See <Link to="/docs#config-file" className="text-primary hover:underline">Configuration</Link>.
              </p>

              <CodeBlock
                code="npx @oxog/react-check init"
                language="bash"
                showLineNumbers={false}
              />
            </section>

            {/* Output Formats */}
            <section id="output-formats" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Output Formats</h2>
              <p className="text-muted-foreground mb-6">
                Reports are written when <code className="px-1 bg-card rounded">--report</code>, <code className="px-1 bg-card rounded">--format</code> or <code className="px-1 bg-card rounded">--output</code> is given, as <code className="px-1 bg-card rounded">reactcheck-report-&lt;timestamp&gt;.&lt;ext&gt;</code> in the output directory. You can also press <kbd className="px-1 bg-card rounded">r</kbd> in the TUI.
              </p>

              <div className="space-y-4">
                {[
                  { name: 'HTML (html)', desc: 'Self-contained page with summary, component table, render chains and fix suggestions', code: 'npx @oxog/react-check http://localhost:3000 --format html --output ./reports' },
                  { name: 'JSON (json)', desc: 'Machine-readable SessionReport; input for the report command', code: 'npx @oxog/react-check http://localhost:3000 --format json --output ./reports' },
                  { name: 'Markdown (md)', desc: 'GitHub-flavored markdown, e.g. for PR comments', code: 'npx @oxog/react-check http://localhost:3000 --format md --output ./reports' },
                ].map((format) => (
                  <div key={format.name} className="p-4 rounded-lg bg-card border border-border">
                    <h4 className="font-semibold text-primary mb-1">{format.name}</h4>
                    <p className="text-sm text-muted-foreground mb-3">{format.desc}</p>
                    <code className="block px-3 py-2 bg-background rounded text-xs font-mono overflow-x-auto">
                      {format.code}
                    </code>
                  </div>
                ))}
              </div>
            </section>

            {/* Proxy Mode */}
            <section id="proxy" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Proxy Mode</h2>
              <p className="text-muted-foreground mb-6">
                <code className="px-1 bg-card rounded">--proxy</code> skips Puppeteer. It starts a proxy on <code className="px-1 bg-card rounded">--port + 1</code> (default 3100) that injects ReactCheck into every HTML page; open the printed URL in any browser. Alternatively add the script tag below to your page before React loads.
              </p>

              <CodeBlock
                code={`npx @oxog/react-check http://localhost:3000 --proxy
# then open http://localhost:3100/ in any browser

<!-- or, in your HTML before React loads: -->
<script src="http://localhost:3100/__reactcheck__/scanner.js"></script>`}
                language="bash"
                showLineNumbers={false}
              />
            </section>

            {/* WebUI Dashboard */}
            <section id="webui" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">WebUI Dashboard</h2>
              <p className="text-muted-foreground mb-6">
                <code className="px-1 bg-card rounded">--webui</code> serves a live dashboard and opens it in your default browser. In WebUI mode the TUI is not shown; Puppeteer still opens the target page.
              </p>

              <CodeBlock
                code={`# Enable WebUI dashboard (http://localhost:3199, opens automatically)
npx @oxog/react-check scan http://localhost:3000 --webui

# Custom WebUI port
npx @oxog/react-check scan http://localhost:3000 --webui --webui-port 8080`}
                language="bash"
                showLineNumbers={false}
              />

              <h3 className="text-lg font-semibold mt-8 mb-4">WebUI Features</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { title: 'Live Summary', desc: 'Components, renders, critical/warning/healthy counts and FPS' },
                  { title: 'Component Table', desc: 'Sortable, searchable list with renders, unnecessary renders and avg time' },
                  { title: 'Live Events', desc: 'Stream of render events as they arrive' },
                  { title: 'Export', desc: 'Download the current dashboard state as JSON' },
                ].map((item) => (
                  <div key={item.title} className="p-4 rounded-lg bg-card border border-border">
                    <h4 className="font-semibold text-primary mb-1">{item.title}</h4>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
              </div>

            </section>

            {/* Browser Overlay */}
            <section id="overlay" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Browser Overlay</h2>
              <p className="text-muted-foreground mb-6">
                The injected script adds an overlay (in a shadow root) that outlines components as they render.
              </p>

              <h3 className="text-lg font-semibold mt-4 mb-4">Overlay Features</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { title: 'Render Outline', desc: 'Each rendered component gets a colored outline that fades out after about 2 seconds' },
                  { title: 'Labels', desc: 'Component name and a render counter that bumps on every render' },
                  { title: 'Severity Colors', desc: 'Color by render count (over 20 / over 50) and a separate color for unnecessary renders' },
                  { title: 'Toolbar', desc: 'Draggable panel with overview, components, chains and settings tabs' },
                ].map((item) => (
                  <div key={item.title} className="p-4 rounded-lg bg-card border border-border">
                    <h4 className="font-semibold text-primary mb-1">{item.title}</h4>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
              </div>

              <h3 className="text-lg font-semibold mt-8 mb-4">Toggle Overlay</h3>
              <p className="text-muted-foreground mb-4">
                You can toggle the overlay on/off while scanning continues:
              </p>

              <div className="space-y-3">
                <div className="p-4 rounded-lg bg-card border border-border">
                  <h4 className="font-semibold mb-2">From TUI</h4>
                  <p className="text-sm text-muted-foreground">Press <kbd className="px-2 py-1 bg-muted rounded text-sm font-mono">o</kbd> to toggle overlay visibility</p>
                </div>
                <div className="p-4 rounded-lg bg-card border border-border">
                  <h4 className="font-semibold mb-2">From Browser Console</h4>
                  <code className="block px-3 py-2 bg-background rounded text-sm font-mono">
                    __REACTCHECK__.toggleOverlay()
                  </code>
                </div>
              </div>

              <div className="mt-4 p-4 rounded-lg bg-info/10 border border-info/20">
                <p className="text-sm">
                  <strong className="text-info">Note:</strong> When overlay is disabled, render tracking continues in the background. Only the visual effects are hidden.
                </p>
              </div>
            </section>

            {/* CI Integration */}
            <section id="ci-integration" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">CI/CD Integration</h2>
              <p className="text-muted-foreground mb-6">
                The CLI exits with code 1 when the scan found critical issues, so a CI step fails on its own. Install ReactCheck and Puppeteer in the job (Puppeteer downloads its Chrome during install), then scan with <code className="px-1 bg-card rounded">--silent --headless --duration</code>.
              </p>

              <CodeBlock
                code={`name: Performance Check

on: [pull_request]

jobs:
  reactcheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'

      - run: npm ci
      - run: npm install --no-save @oxog/react-check puppeteer
      - run: npm run build
      - run: npm run preview &
      - run: npx wait-on http://localhost:4173

      - name: Run ReactCheck
        run: |
          npx react-check http://localhost:4173 \\
            --silent --headless \\
            --duration 30 \\
            --format md,json \\
            --output ./reactcheck-reports`}
                language="yaml"
                filename=".github/workflows/performance.yml"
              />
            </section>

            {/* Exit Codes */}
            <section id="exit-codes" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Exit Codes</h2>
              <p className="text-muted-foreground mb-6">
                Exit codes of the <code className="px-1 bg-card rounded">scan</code> command (<code className="px-1 bg-card rounded">detect</code> and <code className="px-1 bg-card rounded">report</code> return 0 or 2; <code className="px-1 bg-card rounded">init</code> returns 1 when it cannot write the file).
              </p>

              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-card">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold w-20">Code</th>
                      <th className="text-left px-4 py-3 font-semibold">Meaning</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exitCodes.map((row, i) => (
                      <tr key={row.code} className={i % 2 === 0 ? 'bg-background' : 'bg-card/50'}>
                        <td className={`px-4 py-3 font-mono font-bold ${row.color}`}>{row.code}</td>
                        <td className="px-4 py-3 text-muted-foreground">{row.meaning}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Navigation */}
            <div className="flex justify-between items-center pt-8 border-t border-border">
              <Link to="/docs" className="text-primary hover:underline flex items-center gap-1">
                ← Getting Started
              </Link>
              <Link to="/api" className="text-primary hover:underline flex items-center gap-1">
                API Reference <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
