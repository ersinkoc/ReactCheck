import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { DocsSidebar, type SidebarSection } from '@/components/layout';
import { TerminalWindow, CodeBlock, IDEWindow } from '@/components/code';
import { ArrowRight, BookOpen, Zap, Settings, Lightbulb } from 'lucide-react';
import { Link } from 'react-router-dom';

const sidebarSections: SidebarSection[] = [
  {
    title: 'Getting Started',
    items: [
      { name: 'Installation', href: '#installation' },
      { name: 'Quick Start', href: '#quick-start' },
      { name: 'Understanding Output', href: '#output' },
    ],
  },
  {
    title: 'Features',
    items: [
      { name: 'WebUI Dashboard', href: '#webui-dashboard' },
      { name: 'Browser Overlay', href: '#browser-overlay' },
      { name: 'TUI Controls', href: '#tui-controls' },
    ],
  },
  {
    title: 'Concepts',
    items: [
      { name: 'How It Works', href: '#how-it-works' },
      { name: 'Severity Levels', href: '#output' },
    ],
  },
  {
    title: 'Configuration',
    items: [
      { name: 'Config File', href: '#config-file' },
      { name: 'Thresholds', href: '#thresholds' },
      { name: 'Filtering', href: '#filtering' },
    ],
  },
];

const quickStartTerminal = [
  { type: 'command' as const, text: 'npx @oxog/react-check localhost:3000' },
  { type: 'empty' as const, text: '' },
  { type: 'output' as const, text: '╭─ <span style="color: #3b82f6;">ReactCheck</span> ──────────────────────────────────────────' },
  { type: 'output' as const, text: '│⠦ Scanning  Target: http://localhost:3000  Duration: 4.0s' },
  { type: 'output' as const, text: '│FPS: 60 FPS  Components: 7  Renders: 309' },
];

const tuiFrame = [
  '╭─ ReactCheck ───────────────────────────────────────────╮',
  '│⠦ Scanning  Target: http://localhost:3000  Duration: 4.0s│',
  '│FPS: 60 FPS  Components: 7  Renders: 309                │',
  '├────────────────────────────────────────────────────────┤',
  '│🔴 Critical: 2  🟡 Warning: 2  🟢 Healthy: 3            │',
  '│                                                        │',
  '│▶ 🔴 ProductCard [183 renders]                          │',
  '│  🔴 ProductList [61 renders]                           │',
  '│  🟡 SearchBox [31 renders]                             │',
  '│  🟡 SearchInput [31 renders]                           │',
  '│  🟢 App [1 renders]                                    │',
  '│  🟢 Header [1 renders]                                 │',
  '│  🟢 Footer [1 renders]                                 │',
  '├────────────────────────────────────────────────────────┤',
  '│[j/k] Navigate  [Enter] Details  [f] Fix  [c] Chain  [o]│',
  '╰────────────────────────────────────────────────────────╯',
];

const configCode = `/** @type {import('@oxog/react-check').ReactCheckConfig} */
export default {
  // Component name patterns (* and ?)
  include: [],
  exclude: ['DebugPanel', '*Provider'],

  // Severity thresholds
  thresholds: {
    critical: 50, // render count for critical severity
    warning: 20,  // render count for warning severity
    fps: 30,      // FPS drop threshold
  },

  // Report settings (used when reports are written)
  report: {
    formats: ['html', 'json'],
    output: './reactcheck-reports',
  },

  // Fix-suggestion rules: 'off' disables a rule
  rules: {
    'state-too-high': 'off',
  },
};`;

export function DocsPage() {
  return (
    <div className="pt-16">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex gap-12">
          {/* Sidebar */}
          <DocsSidebar sections={sidebarSections} className="hidden lg:block" />

          {/* Content */}
          <div className="flex-1 min-w-0 max-w-3xl">
            {/* Header */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-12"
            >
              <Badge variant="secondary" className="mb-4">
                <BookOpen className="w-3 h-3 mr-1" />
                Documentation
              </Badge>
              <h1 className="text-4xl font-bold mb-4">Getting Started</h1>
              <p className="text-xl text-muted-foreground">
                Learn how to use ReactCheck to find and fix performance issues in your React applications.
              </p>
            </motion.div>

            {/* Installation */}
            <section id="installation" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <Zap className="w-6 h-6 text-primary" />
                Installation
              </h2>
              <p className="text-muted-foreground mb-6">
                ReactCheck can be used directly with npx—no installation required. For repeated use, you can install it globally or as a dev dependency.
              </p>

              <div className="space-y-4">
                <CodeBlock
                  code="npx @oxog/react-check localhost:3000"
                  language="bash"
                  filename="Using npx (recommended)"
                  showLineNumbers={false}
                />

                <CodeBlock
                  code={`# Global installation
npm install -g @oxog/react-check

# Or as a dev dependency
npm install -D @oxog/react-check`}
                  language="bash"
                  filename="Installation options"
                  showLineNumbers={false}
                />
              </div>

              <div className="mt-6 p-4 rounded-lg bg-primary/10 border border-primary/20">
                <p className="text-sm">
                  <strong className="text-primary">Note:</strong> ReactCheck requires Node.js 18+. Scanning a URL launches Chrome through Puppeteer, an optional peer dependency: install it next to ReactCheck (<code className="px-1 bg-card rounded">npm install -D @oxog/react-check puppeteer</code>). Without it the CLI installs it once in an interactive terminal, into its own cache directory (so <code className="px-1 bg-card rounded">npx</code> works too), and exits with code 2 if it still cannot load it; in CI, without a TTY or with <code className="px-1 bg-card rounded">REACTCHECK_NO_INSTALL=1</code> it exits with code 2. <code className="px-1 bg-card rounded">--proxy</code> mode works without Puppeteer.
                </p>
              </div>
            </section>

            {/* Quick Start */}
            <section id="quick-start" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Quick Start</h2>
              <p className="text-muted-foreground mb-6">
                Start your React development server, then run ReactCheck pointing to your app's URL.
              </p>

              <div className="space-y-6">
                <div>
                  <p className="text-sm font-medium mb-2 text-muted-foreground">1. Start your React app</p>
                  <CodeBlock
                    code="npm run dev"
                    language="bash"
                    showLineNumbers={false}
                  />
                </div>

                <div>
                  <p className="text-sm font-medium mb-2 text-muted-foreground">2. Run ReactCheck in another terminal</p>
                  <TerminalWindow
                    lines={quickStartTerminal}
                    title="Terminal"
                    autoPlay={false}
                  />
                </div>

                <div>
                  <p className="text-sm font-medium mb-2 text-muted-foreground">3. Interact with your app</p>
                  <p className="text-muted-foreground">
                    Use your app normally—click buttons, navigate pages, fill forms. ReactCheck monitors all component renders in real-time.
                  </p>
                </div>

                <div>
                  <p className="text-sm font-medium mb-2 text-muted-foreground">4. View results</p>
                  <p className="text-muted-foreground">
                    Press <kbd className="px-2 py-1 bg-card rounded border border-border text-xs">q</kbd> to stop. ReactCheck prints a summary; add <code className="px-1 bg-card rounded">--fix</code> to print fix suggestions and <code className="px-1 bg-card rounded">--report</code> to write HTML, JSON and Markdown reports.
                  </p>
                </div>
              </div>
            </section>

            {/* Understanding Output */}
            <section id="output" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Understanding the Output</h2>
              <p className="text-muted-foreground mb-6">
                In an interactive terminal ReactCheck shows a live TUI with render counts and severity per component (captured from a real scan):
              </p>

              <div className="rounded-lg border border-border overflow-x-auto bg-card p-6 font-mono text-sm">
                <pre className="text-muted-foreground leading-relaxed">{tuiFrame.join('\n')}</pre>
              </div>

              <div className="mt-6 grid sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg bg-critical/10 border border-critical/20">
                  <Badge variant="critical" className="mb-2">Critical</Badge>
                  <p className="text-sm text-muted-foreground">
                    Render count reached the critical threshold (default 50).
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-warning/10 border border-warning/20">
                  <Badge variant="warning" className="mb-2">Warning</Badge>
                  <p className="text-sm text-muted-foreground">
                    Render count reached the warning threshold (default 20).
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-healthy/10 border border-healthy/20">
                  <Badge variant="healthy" className="mb-2">Healthy</Badge>
                  <p className="text-sm text-muted-foreground">
                    Render count below the warning threshold.
                  </p>
                </div>
              </div>
            </section>

            {/* WebUI Dashboard */}
            <section id="webui-dashboard" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">WebUI Dashboard</h2>
              <p className="text-muted-foreground mb-6">
                <code className="px-1 bg-card rounded">--webui</code> serves a live dashboard (default port 3199) and opens it in your default browser. The TUI is not shown in WebUI mode; Puppeteer still opens the target page.
              </p>

              <CodeBlock
                code={`# Enable WebUI dashboard
npx @oxog/react-check scan --webui http://localhost:3000

# Custom port
npx @oxog/react-check scan --webui --webui-port 8080 http://localhost:3000`}
                language="bash"
                showLineNumbers={false}
              />

              <div className="mt-6 grid sm:grid-cols-2 gap-4">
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
            <section id="browser-overlay" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Browser Overlay</h2>
              <p className="text-muted-foreground mb-6">
                ReactCheck injects a visual overlay into the target page that highlights component renders in real-time.
              </p>

              <div className="grid sm:grid-cols-2 gap-4 mb-6">
                {[
                  { title: 'Render Outline', desc: 'Each rendered component gets a colored outline that fades out after about 2 seconds' },
                  { title: 'Labels', desc: 'Component name and a render counter that bumps on every render' },
                  { title: 'Severity Colors', desc: 'Color by render count using the scan thresholds (default 20 / 50) and a separate color for unnecessary renders' },
                  { title: 'Toolbar', desc: 'Draggable panel with overview, components, chains and settings tabs' },
                ].map((item) => (
                  <div key={item.title} className="p-4 rounded-lg bg-card border border-border">
                    <h4 className="font-semibold text-primary mb-1">{item.title}</h4>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
              </div>

              <h3 className="text-lg font-semibold mb-3">Toggle Overlay</h3>
              <p className="text-muted-foreground mb-4">
                You can toggle the overlay on/off while scanning:
              </p>
              <ul className="space-y-2 text-muted-foreground">
                <li>• Press <kbd className="px-2 py-1 bg-card rounded border border-border text-xs">o</kbd> in TUI to toggle</li>
                <li>• Run <code className="px-2 py-1 bg-card rounded text-sm">__REACTCHECK__.toggleOverlay()</code> in browser console</li>
              </ul>
            </section>

            {/* TUI Controls */}
            <section id="tui-controls" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">TUI Keyboard Controls</h2>
              <p className="text-muted-foreground mb-6">
                The interactive TUI provides keyboard shortcuts for navigation and control.
              </p>

              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-card">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold w-24">Key</th>
                      <th className="text-left px-4 py-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { key: 'j/k or ↑↓', action: 'Navigate component list' },
                      { key: 'Enter', action: 'View component details' },
                      { key: 'Esc', action: 'Go back to list view' },
                      { key: 'f', action: 'Show fix suggestions for selected component' },
                      { key: 'c', action: 'Show render chain view' },
                      { key: 'o', action: 'Toggle browser overlay on/off' },
                      { key: 'r', action: 'Generate report' },
                      { key: 'p', action: 'Pause/resume scanning' },
                      { key: 'q', action: 'Quit' },
                    ].map((row, i) => (
                      <tr key={row.key} className={i % 2 === 0 ? 'bg-background' : 'bg-card/50'}>
                        <td className="px-4 py-3 font-mono text-primary">{row.key}</td>
                        <td className="px-4 py-3 text-muted-foreground">{row.action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* How It Works */}
            <section id="how-it-works" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <Lightbulb className="w-6 h-6 text-primary" />
                How It Works
              </h2>
              <p className="text-muted-foreground mb-6">
                ReactCheck uses Puppeteer to launch a browser and inject a monitoring script into your React application.
              </p>

              <ol className="space-y-4">
                <li className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">1</div>
                  <div>
                    <h4 className="font-semibold">Browser Launch</h4>
                    <p className="text-muted-foreground">ReactCheck starts a local WebSocket server (port 3099), launches Chrome through Puppeteer and injects its browser script before the page's own scripts run.</p>
                  </div>
                </li>
                <li className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">2</div>
                  <div>
                    <h4 className="font-semibold">React Detection</h4>
                    <p className="text-muted-foreground">The script installs (or wraps) React's DevTools global hook, so React reports every commit to it. No changes to your code are needed.</p>
                  </div>
                </li>
                <li className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">3</div>
                  <div>
                    <h4 className="font-semibold">Render Monitoring</h4>
                    <p className="text-muted-foreground">For each commit only the fibers that actually rendered are counted; a render is marked unnecessary when neither props nor state changed compared to the previous committed fiber.</p>
                  </div>
                </li>
                <li className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">4</div>
                  <div>
                    <h4 className="font-semibold">Analysis</h4>
                    <p className="text-muted-foreground">Render data is analyzed to detect patterns, chains, and suggest fixes.</p>
                  </div>
                </li>
              </ol>
            </section>

            {/* Config File */}
            <section id="config-file" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <Settings className="w-6 h-6 text-primary" />
                Configuration
              </h2>
              <p className="text-muted-foreground mb-6">
                <code className="px-2 py-1 bg-card rounded border border-border text-sm">react-check init</code> creates a <code className="px-2 py-1 bg-card rounded border border-border text-sm">reactcheck.config.js</code>. ReactCheck looks for <code className="px-1 bg-card rounded">reactcheck.config.&#123;js,mjs,cjs,json&#125;</code>, <code className="px-1 bg-card rounded">.reactcheckrc</code>, <code className="px-1 bg-card rounded">.reactcheckrc.js</code> or <code className="px-1 bg-card rounded">.reactcheckrc.json</code> in the current directory and its parents, or uses <code className="px-1 bg-card rounded">--config &lt;path&gt;</code>.
              </p>

              <IDEWindow
                files={[{
                  name: 'reactcheck.config.js',
                  language: 'javascript',
                  code: configCode,
                }]}
                title="VS Code — reactcheck.config.js"
              />
              <p className="text-sm text-muted-foreground mt-4">
                Rule ids: <code className="px-1 bg-card rounded">unnecessary-rerenders-memo</code>, <code className="px-1 bg-card rounded">expensive-computation-memo</code>, <code className="px-1 bg-card rounded">function-prop-stability</code>, <code className="px-1 bg-card rounded">context-over-subscription</code>, <code className="px-1 bg-card rounded">state-too-high</code>, <code className="px-1 bg-card rounded">extract-heavy-child</code>. See <Link to="/fixes" className="text-primary hover:underline">Fix Suggestions</Link>.
              </p>
            </section>

            {/* Severity Levels */}
            <section id="thresholds" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Thresholds</h2>
              <p className="text-muted-foreground mb-6">
                A component becomes a warning at 20 renders and critical at 50 by default. Override them per run (flags win over the config file, which wins over the defaults). The critical threshold must be greater than the warning threshold.
              </p>

              <CodeBlock
                code={`# Strict thresholds for performance-critical apps
npx @oxog/react-check localhost:3000 --threshold-warning 5 --threshold-critical 25

# Relaxed thresholds for dashboard apps
npx @oxog/react-check localhost:3000 --threshold-warning 50 --threshold-critical 200`}
                language="bash"
                showLineNumbers={false}
              />
            </section>

            <section id="filtering" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Filtering</h2>
              <p className="text-muted-foreground">
                <code className="px-1 bg-card rounded">include</code> and <code className="px-1 bg-card rounded">exclude</code> in the config file (or the <code className="px-1 bg-card rounded">createScanner()</code> / <code className="px-1 bg-card rounded">quickScan()</code> options) take component-name patterns: <code className="px-1 bg-card rounded">*</code> matches any characters, <code className="px-1 bg-card rounded">?</code> exactly one, and the whole name must match. An empty <code className="px-1 bg-card rounded">include</code> tracks every component. There are no command-line flags for filtering.
              </p>
            </section>

            {/* Next Steps */}
            <section className="mt-16 p-6 rounded-xl bg-card border border-border">
              <h3 className="text-lg font-semibold mb-4">Next Steps</h3>
              <div className="grid sm:grid-cols-2 gap-4">
                <Link
                  to="/cli"
                  className="p-4 rounded-lg bg-background hover:bg-muted transition-colors group"
                >
                  <h4 className="font-medium mb-1 group-hover:text-primary transition-colors">
                    CLI Reference
                    <ArrowRight className="inline w-4 h-4 ml-1" />
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    All commands, flags, and options.
                  </p>
                </Link>
                <Link
                  to="/api"
                  className="p-4 rounded-lg bg-background hover:bg-muted transition-colors group"
                >
                  <h4 className="font-medium mb-1 group-hover:text-primary transition-colors">
                    API Reference
                    <ArrowRight className="inline w-4 h-4 ml-1" />
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    Programmatic usage in Node.js.
                  </p>
                </Link>
                <Link
                  to="/fixes"
                  className="p-4 rounded-lg bg-background hover:bg-muted transition-colors group"
                >
                  <h4 className="font-medium mb-1 group-hover:text-primary transition-colors">
                    Fix Suggestions
                    <ArrowRight className="inline w-4 h-4 ml-1" />
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    All fix types explained with examples.
                  </p>
                </Link>
                <Link
                  to="/examples"
                  className="p-4 rounded-lg bg-background hover:bg-muted transition-colors group"
                >
                  <h4 className="font-medium mb-1 group-hover:text-primary transition-colors">
                    Examples
                    <ArrowRight className="inline w-4 h-4 ml-1" />
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    Framework and CI/CD integration.
                  </p>
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
