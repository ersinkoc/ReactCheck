/**
 * ReactCheck - Zero-dependency React Performance Scanner
 *
 * A comprehensive tool for scanning, diagnosing, and fixing React performance issues.
 *
 * @packageDocumentation
 */

// Re-export all types
export * from './types.js';

// Re-export core modules
export {
  Scanner,
  StatsCollector,
  ChainAnalyzer,
  FixSuggester,
  getComponentName,
  walkFiberTree,
  isUserComponent,
  isHostComponent,
  isMemoized,
  getParentFiber,
  getFiberDOMNode,
  getChangedProps,
  shallowEqual,
  createRenderInfo,
  getReactVersion,
  getOwner,
  getComponentPath,
  findFiberByName,
  FiberTag,
  type ScannerEvents,
  type StatsEvents,
  type ChainEvents,
  type FixEvents,
} from './core/index.js';

// Re-export report generators
export {
  generateReport,
  generateJSONReport,
  generateMarkdownReport,
  generateHTMLReport,
  parseJSONReport,
  validateJSONReport,
  saveReport,
  saveReports,
  ReportGenerator,
  type ReportFormat,
} from './report/index.js';

// Re-export framework detection
export {
  detectFramework,
  detectFrameworkFromWindow,
  getFrameworkTips,
  frameworkDetectors,
} from './detect/index.js';

// Re-export utilities
export {
  // Colors
  colors,
  supportsColor,
  stripAnsi,
  // Event emitter
  EventEmitter,
  // Format utilities
  formatDuration,
  formatBytes,
  formatNumber,
  formatPercent,
  formatRenderTime,
  truncate,
  pad,
  escapeHtml,
  // File system utilities
  exists,
  readTextFile,
  writeTextFile,
  readJsonFile,
  writeJsonFile,
  ensureDir,
  findUp,
  joinPath,
  resolvePath,
  getDirName,
  getBaseName,
  getExtension,
  // Logger
  Logger,
  LogLevel,
  // Pattern matching
  matchComponentPattern,
} from './utils/index.js';

// Re-export server modules (Node.js only)
export {
  WebSocketServer,
  WebSocketClient,
  handleBrowserMessages,
  ProxyServer,
  BrowserLauncher,
  isPuppeteerAvailable,
  loadInjectionScript,
  type WebSocketServerEvents,
  type ProxyServerEvents,
  type ProxyOptions,
  type BrowserLaunchOptions,
  type BrowserEvents,
  type PuppeteerPageLike,
  type PuppeteerBrowserLike,
} from './server/index.js';

// Re-export browser modules (for injection script)
export {
  BrowserScanner,
  Overlay,
  ReactCheckInjector,
  installReactCheck,
  type BrowserScannerEvents,
  type OverlayConfig,
} from './browser/index.js';

// Package version
export { VERSION } from './version.js';

/**
 * Create a new ReactCheck scanner instance with default options
 *
 * @example
 * ```typescript
 * import { createScanner } from '@oxog/react-check';
 *
 * const scanner = createScanner({
 *   thresholds: { critical: 50, warning: 20 }
 * });
 *
 * scanner.on('render', (info) => {
 *   console.log(`${info.componentName} rendered`);
 * });
 *
 * scanner.start();
 * ```
 */
export function createScanner(
  options: {
    thresholds?: { critical?: number; warning?: number; fps?: number };
    /** Only track components matching one of these glob patterns */
    include?: string[];
    /** Ignore components matching one of these glob patterns */
    exclude?: string[];
  } = {}
): Scanner {
  const config: Partial<ScannerConfig> = {};
  if (options.include) config.include = options.include;
  if (options.exclude) config.exclude = options.exclude;
  return new Scanner({
    thresholds: {
      critical: options.thresholds?.critical ?? 50,
      warning: options.thresholds?.warning ?? 20,
      ...(options.thresholds?.fps !== undefined ? { fps: options.thresholds.fps } : {}),
    },
    config,
  });
}

/**
 * Create a new report generator
 *
 * @example
 * ```typescript
 * import { createReportGenerator } from '@oxog/react-check';
 *
 * const generator = createReportGenerator({
 *   formats: ['html', 'json'],
 *   output: './reports',
 * });
 *
 * const paths = await generator.saveAll(report);
 * ```
 */
export function createReportGenerator(
  options: {
    formats?: Array<'html' | 'json' | 'md'>;
    output?: string;
    includeSourceCode?: boolean;
  } = {}
): ReportGenerator {
  return new ReportGenerator({
    enabled: true,
    formats: options.formats ?? ['html', 'json'],
    output: options.output ?? './reactcheck-reports',
    includeSourceCode: options.includeSourceCode ?? false,
  });
}

export { quickScan, type QuickScanOptions } from './quick-scan.js';

// Imports used by the factory helpers above
import type { ScannerConfig } from './types.js';
import { Scanner } from './core/scanner.js';
import { ReportGenerator } from './report/index.js';
