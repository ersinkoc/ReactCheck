/**
 * One-call programmatic scan of a URL
 * @packageDocumentation
 */

import type { RenderChainInfo, SessionReport } from './types.js';
import { ReactCheckError, ErrorCode } from './types.js';
import { Scanner } from './core/scanner.js';
import { ReportGenerator } from './report/index.js';
import { WebSocketServer, handleBrowserMessages } from './server/websocket.js';
import { BrowserLauncher, isPuppeteerAvailable } from './server/browser.js';
import { loadInjectionScript } from './server/inject-script.js';
import { formatDate, generateId } from './utils/format.js';
import { VERSION } from './version.js';

/**
 * Options for {@link quickScan}
 */
export interface QuickScanOptions {
  /** How long to observe the page, in milliseconds (default: 30000) */
  duration?: number;
  /** Run the browser headless (default: true) */
  headless?: boolean;
  /** Directory to write reports to (no files are written when omitted) */
  output?: string;
  /** Report formats to write when `output` is set (default: html, json) */
  formats?: Array<'html' | 'json' | 'md'>;
  /** Render-count thresholds */
  thresholds?: { critical?: number; warning?: number; fps?: number };
  /** Only track components matching these glob patterns */
  include?: string[];
  /** Ignore components matching these glob patterns */
  exclude?: string[];
  /** Port for the internal WebSocket server (default: a free ephemeral port) */
  port?: number;
  /** Extra Chrome arguments passed to Puppeteer */
  browserArgs?: string[];
}

/**
 * Quick scan a URL and generate a report. Launches Chrome through Puppeteer
 * (an optional peer dependency), injects the ReactCheck browser script, records
 * renders for `duration` milliseconds and returns the session report.
 *
 * @example
 * ```typescript
 * import { quickScan } from '@oxog/react-check';
 *
 * const report = await quickScan('http://localhost:3000', {
 *   duration: 30000,
 *   headless: true,
 * });
 *
 * console.log(`Found ${report.summary.criticalIssues} critical issues`);
 * ```
 * @throws ReactCheckError BROWSER_LAUNCH_FAILED when Puppeteer is missing or the
 *   browser cannot start, REACT_NOT_FOUND when no React render was observed
 */
export async function quickScan(
  url: string,
  options: QuickScanOptions = {}
): Promise<SessionReport> {
  if (!(await isPuppeteerAvailable())) {
    throw new ReactCheckError(
      ErrorCode.BROWSER_LAUNCH_FAILED,
      'Puppeteer is required for quickScan. Install it with: npm install puppeteer'
    );
  }

  const target = url.includes('://') ? url : `http://${url}`;
  const duration = options.duration ?? 30000;
  const startTime = Date.now();

  const critical = options.thresholds?.critical ?? 50;
  const warning = options.thresholds?.warning ?? 20;
  const scanner = new Scanner({
    thresholds: {
      critical,
      warning,
      ...(options.thresholds?.fps !== undefined ? { fps: options.thresholds.fps } : {}),
    },
    config: {
      ...(options.include ? { include: options.include } : {}),
      ...(options.exclude ? { exclude: options.exclude } : {}),
    },
  });

  const chains: RenderChainInfo[] = [];
  scanner.on('chain', (chain) => {
    chains.push(chain);
  });

  const wsServer = new WebSocketServer(options.port ?? 0);
  let launcher: BrowserLauncher | null = null;

  try {
    await wsServer.start();
    wsServer.on('connection', (client) => {
      handleBrowserMessages(client, (message) => {
        switch (message.type) {
          case 'render':
            scanner.addRender(message.payload);
            break;
          case 'fps':
            scanner.recordFps(message.payload);
            break;
          case 'ready':
            client.send(JSON.stringify({ type: 'start' }));
            client.send(
              JSON.stringify({ type: 'config', payload: { thresholds: { warning, critical } } })
            );
            break;
          default:
            break;
        }
      });
    });

    scanner.start();

    launcher = new BrowserLauncher({
      url: target,
      headless: options.headless ?? true,
      wsPort: wsServer.getPort(),
      ...(options.browserArgs ? { args: options.browserArgs } : {}),
    });
    // Avoid an unhandled 'error' event; failures surface through launch()
    launcher.on('error', () => {});
    launcher.setInjectionScript(await loadInjectionScript(wsServer.getPort()));

    try {
      await launcher.launch();
    } catch (error) {
      throw new ReactCheckError(
        ErrorCode.BROWSER_LAUNCH_FAILED,
        `Could not open ${target}: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    await new Promise((resolve) => setTimeout(resolve, duration));
  } finally {
    scanner.stop();
    if (launcher) {
      await launcher.close().catch(() => undefined);
    }
    await wsServer.stop();
  }

  const exported = scanner.export();
  if (exported.stats.summary.totalRenders === 0) {
    throw new ReactCheckError(
      ErrorCode.REACT_NOT_FOUND,
      'No React renders were observed. Make sure the page uses React (development or production build) and is reachable.'
    );
  }

  const report: SessionReport = {
    version: VERSION,
    generated: formatDate(),
    session: {
      url: target,
      duration: Date.now() - startTime,
      timestamp: formatDate(new Date(startTime)),
      id: generateId('scan'),
    },
    summary: exported.stats.summary,
    components: exported.stats.components,
    chains,
    timeline: [],
    framework: null,
    // Regenerated from the final stats (suggestions made mid-scan go stale)
    suggestions: exported.suggestions,
  };

  if (options.output) {
    const generator = new ReportGenerator({
      enabled: true,
      formats: options.formats ?? ['html', 'json'],
      output: options.output,
      includeSourceCode: false,
    });
    await generator.saveAll(report);
  }

  return report;
}
