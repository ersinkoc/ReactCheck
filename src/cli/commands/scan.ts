/**
 * Scan command implementation
 * @packageDocumentation
 */

import type {
  ReactCheckConfig,
  SessionReport,
  FixSuggestion,
  RenderChainInfo,
  SessionInfo,
  RenderInfo,
  BrowserMessage,
} from '../../types.js';
import type { ParsedArgs } from '../args.js';
import {
  getStringFlag,
  getBooleanFlag,
  getNumberFlag,
  normalizeTarget,
  parseFormatList,
} from '../args.js';
import { loadConfig, configToOptions } from '../config.js';
import { Scanner } from '../../core/scanner.js';
import { TUI } from '../tui/index.js';
import { Logger, LogLevel } from '../../utils/logger.js';
import { generateId, formatDuration, formatDate } from '../../utils/format.js';
import { colors, semantic } from '../../utils/colors.js';
import {
  WebSocketServer,
  handleBrowserMessages,
  type WebSocketClient,
} from '../../server/websocket.js';
import { BrowserLauncher, isPuppeteerAvailable } from '../../server/browser.js';
import { loadInjectionScript } from '../../server/inject-script.js';
import { ProxyServer } from '../../server/proxy.js';
import { WebUIServer } from '../../webui/server.js';
import { exec, execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { getPuppeteerInstallDir } from '../../server/puppeteer-loader.js';
import { VERSION } from '../../version.js';

const logger = new Logger({ prefix: 'scan', level: LogLevel.INFO });

/**
 * Whether puppeteer may be installed automatically: only in an interactive
 * terminal, never in CI, and never when REACTCHECK_NO_INSTALL is set
 * @returns true when auto-install is allowed
 */
export function canAutoInstall(
  env: NodeJS.ProcessEnv = process.env,
  isTTY: boolean = process.stdin.isTTY === true && process.stdout.isTTY === true
): boolean {
  if (!isTTY) return false;
  if (env['CI'] !== undefined && env['CI'] !== '' && env['CI'] !== 'false' && env['CI'] !== '0')
    return false;
  if (env['REACTCHECK_NO_INSTALL'] !== undefined && env['REACTCHECK_NO_INSTALL'] !== '')
    return false;
  return true;
}

/** Hooks used by {@link installPuppeteer} (replaceable in tests) */
export interface PuppeteerInstallDeps {
  /** Directory to install into */
  installDir: string;
  /** Run a shell command in a directory; throws on failure */
  run: (command: string, cwd: string) => void;
  /** Whether Puppeteer can be loaded now */
  isAvailable: () => Promise<boolean>;
  /** Print a line for the user */
  print: (line: string) => void;
}

/**
 * Default installer hooks: install into ReactCheck's own Puppeteer directory
 * (see getPuppeteerInstallDir), which is where loadPuppeteer looks
 * @returns Installer hooks
 */
function defaultInstallDeps(): PuppeteerInstallDeps {
  return {
    installDir: getPuppeteerInstallDir(),
    run: (command, cwd) => {
      execSync(command, { cwd, stdio: 'inherit', timeout: 300000 });
    },
    isAvailable: isPuppeteerAvailable,
    // eslint-disable-next-line no-console
    print: (line) => console.log(line),
  };
}

/**
 * Install Puppeteer once into ReactCheck's own directory and load it from
 * there, in the same process. It never restarts the CLI: when Puppeteer is
 * still not loadable after one install attempt it reports how to install it.
 * @param deps - Installer hooks
 * @returns true when Puppeteer is available and the scan can continue
 */
export async function installPuppeteer(
  deps: PuppeteerInstallDeps = defaultInstallDeps()
): Promise<boolean> {
  const { installDir, print } = deps;
  print('');
  print(colors.cyan + '📦 Puppeteer is required for browser automation.' + colors.reset);
  print(
    colors.gray +
      `   Installing puppeteer into ${installDir} (this may take a minute)` +
      colors.reset
  );
  print('');

  try {
    mkdirSync(installDir, { recursive: true });
    const manifest = joinPath(installDir, 'package.json');
    if (!existsSync(manifest)) {
      writeFileSync(
        manifest,
        JSON.stringify({ name: 'react-check-puppeteer', private: true }, null, 2) + '\n'
      );
    }
    deps.run('npm install puppeteer --no-audit --no-fund', installDir);
  } catch (error) {
    print('');
    logger.error(
      `Failed to install puppeteer automatically: ${error instanceof Error ? error.message : String(error)}`
    );
    printManualInstallHelp();
    return false;
  }

  if (!(await deps.isAvailable())) {
    print('');
    logger.error(`Puppeteer was installed into ${installDir} but still cannot be loaded.`);
    printManualInstallHelp();
    return false;
  }

  print('');
  print(colors.green + '✓ Puppeteer installed successfully!' + colors.reset);
  print('');
  return true;
}

/**
 * Explain how to install Puppeteer by hand
 */
function printManualInstallHelp(): void {
  logger.info(
    'Install it in your project and run react-check from there: npm install --save-dev puppeteer @oxog/react-check'
  );
  logger.info('Or install both globally: npm install -g @oxog/react-check puppeteer');
  logger.info('Or use --proxy mode and open the proxied URL in your own browser.');
  logger.info('Set REACTCHECK_NO_INSTALL=1 to skip the automatic install.');
}

/**
 * Scan command options derived from CLI args
 */
export interface ScanOptions {
  /** Target URL */
  target: string;
  /** Use proxy mode */
  proxy: boolean;
  /** Silent/headless mode */
  silent: boolean;
  /** Generate reports */
  report: boolean;
  /** Report format as given on the command line (may be a comma-separated list) */
  format: string;
  /** Report formats to write */
  formats: Array<'html' | 'json' | 'md'>;
  /** Report output directory */
  output: string;
  /** Show fix suggestions */
  fix: boolean;
  /** Verbose output */
  verbose: boolean;
  /** WebSocket port */
  port: number;
  /** Critical threshold */
  thresholdCritical: number;
  /** Warning threshold */
  thresholdWarning: number;
  /** FPS threshold */
  fpsThreshold: number;
  /** Headless browser */
  headless: boolean;
  /** Max duration in seconds */
  duration?: number | undefined;
  /** Config file path */
  configPath?: string | undefined;
  /** Enable WebUI dashboard */
  webui: boolean;
  /** WebUI port */
  webuiPort: number;
  /** Component include patterns (from the config file) */
  include?: string[];
  /** Component exclude patterns (from the config file) */
  exclude?: string[];
}

/**
 * Report formats selected by a `--format` value
 * @param value - Flag value such as `all` or `html,json`
 * @returns Valid formats
 */
function toFormats(value: string): Array<'html' | 'json' | 'md'> {
  return parseFormatList(value).filter(
    (f): f is 'html' | 'json' | 'md' => f === 'html' || f === 'json' || f === 'md'
  );
}

/**
 * Parse a positive number of seconds
 * @param value - Flag value
 * @returns Seconds or undefined
 */
function toSeconds(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Parse scan options from CLI args
 * @param args - Parsed CLI arguments
 * @returns Scan options
 */
export function parseScanOptions(args: ParsedArgs): ScanOptions {
  const format = getStringFlag(args, 'format') ?? 'all';
  const provided = args.provided;
  // An explicit --format or --output implies that reports are wanted
  const reportRequested =
    getBooleanFlag(args, 'report') ||
    (provided?.has('format') ?? false) ||
    (provided?.has('output') ?? false);
  return {
    target: normalizeTarget(args.target ?? 'localhost:3000'),
    proxy: getBooleanFlag(args, 'proxy'),
    silent: getBooleanFlag(args, 'silent'),
    report: reportRequested,
    format,
    formats: toFormats(format),
    output: getStringFlag(args, 'output') ?? './reactcheck-reports',
    fix: getBooleanFlag(args, 'fix'),
    verbose: getBooleanFlag(args, 'verbose'),
    port: getNumberFlag(args, 'port') ?? 3099,
    thresholdCritical: getNumberFlag(args, 'threshold-critical') ?? 50,
    thresholdWarning: getNumberFlag(args, 'threshold-warning') ?? 20,
    fpsThreshold: getNumberFlag(args, 'fps-threshold') ?? 30,
    headless: getBooleanFlag(args, 'headless'),
    duration: toSeconds(getStringFlag(args, 'duration')),
    configPath: getStringFlag(args, 'config'),
    webui: getBooleanFlag(args, 'webui'),
    webuiPort: getNumberFlag(args, 'webui-port') ?? 3199,
  };
}

/**
 * Merge CLI options with a loaded config file. Precedence: flags given on the
 * command line > config file > built-in defaults. (parseArgs fills in default
 * values, so whether a flag was explicitly given decides precedence.)
 * @param options - Options parsed from the command line
 * @param config - Loaded configuration
 * @param provided - Flags given explicitly (undefined = treat all as given)
 * @returns Merged scan options
 */
export function mergeScanOptions(
  options: ScanOptions,
  config: Required<ReactCheckConfig>,
  provided?: Set<string>
): ScanOptions {
  const configOptions = configToOptions(config);
  const given = (flag: string): boolean => provided?.has(flag) ?? true;
  return {
    ...options,
    thresholdCritical: given('threshold-critical')
      ? options.thresholdCritical
      : configOptions.thresholds.critical,
    thresholdWarning: given('threshold-warning')
      ? options.thresholdWarning
      : configOptions.thresholds.warning,
    fpsThreshold: given('fps-threshold') ? options.fpsThreshold : configOptions.thresholds.fps,
    output: given('output') ? options.output : configOptions.report.output,
    formats: given('format') ? options.formats : configOptions.report.formats,
    include: configOptions.include,
    exclude: configOptions.exclude,
  };
}

/** WebSocket client interface */
type WSClient = Pick<WebSocketClient, 'send'>;

/**
 * Scan session state
 */
interface ScanSession {
  /** Session ID */
  id: string;
  /** Start time */
  startTime: number;
  /** Scanner instance */
  scanner: Scanner;
  /** TUI instance */
  tui: TUI | null;
  /** WebSocket server */
  wsServer: WebSocketServer | null;
  /** Browser launcher */
  browser: BrowserLauncher | null;
  /** WebUI server */
  webui: WebUIServer | null;
  /** Options */
  options: ScanOptions;
  /** Whether session is active */
  active: boolean;
  /** Render chains collected */
  chains: RenderChainInfo[];
  /** Fix suggestions collected */
  suggestions: FixSuggestion[];
  /** Whether overlay is enabled on browser */
  overlayEnabled: boolean;
  /** Connected browser clients for sending messages */
  browserClients: Set<WSClient>;
  /** Proxy server (proxy mode only) */
  proxy: ProxyServer | null;
}

/**
 * Run the scan command
 * @param args - Parsed CLI arguments
 * @returns Exit code
 */
export async function runScanCommand(args: ParsedArgs): Promise<number> {
  const options = parseScanOptions(args);

  // Load config file
  const { config, configPath, fromFile } = await loadConfig(options.configPath);
  if (fromFile) {
    logger.info(`Using config: ${configPath}`);
  }

  const configOptions = configToOptions(config);
  const mergedOptions = mergeScanOptions(options, config, args.provided);

  // Create session
  const session: ScanSession = {
    id: generateId('scan'),
    startTime: Date.now(),
    scanner: new Scanner({
      thresholds: {
        critical: mergedOptions.thresholdCritical,
        warning: mergedOptions.thresholdWarning,
        fps: mergedOptions.fpsThreshold,
      },
      rules: configOptions.rules,
      config: {
        fpsThreshold: mergedOptions.fpsThreshold,
        ...(mergedOptions.include ? { include: mergedOptions.include } : {}),
        ...(mergedOptions.exclude ? { exclude: mergedOptions.exclude } : {}),
      },
    }),
    tui: null,
    wsServer: null,
    browser: null,
    webui: null,
    options: mergedOptions,
    active: true,
    chains: [],
    suggestions: [],
    overlayEnabled: true,
    browserClients: new Set(),
    proxy: null,
  };

  // Browser mode needs Puppeteer. Check (and install it once if allowed) before
  // the TUI takes over the terminal, so messages and npm output stay visible.
  if (!mergedOptions.proxy && !(await isPuppeteerAvailable())) {
    if (!canAutoInstall()) {
      logger.error('Puppeteer is required to launch a browser but is not installed.');
      logger.info('Install it with: npm install --save-dev puppeteer');
      logger.info('Or use --proxy mode and open the proxied URL in your own browser.');
      return 2;
    }
    // Install once and continue in this process (no restart)
    if (!(await installPuppeteer())) {
      return 2;
    }
  }

  // Set up scanner event handlers
  setupScannerEvents(session);

  // Start TUI if not silent and not proxy mode and not webui mode and stdin is a TTY
  const useTUI =
    !mergedOptions.silent && !mergedOptions.proxy && !mergedOptions.webui && process.stdin.isTTY;
  if (useTUI) {
    session.tui = new TUI(mergedOptions.target);
    setupTUIEvents(session);
    // Set up data polling - TUI will poll scanner data on each render
    session.tui.setDataProvider(() => ({
      components: session.scanner.getSnapshot(),
      summary: session.scanner.getSummary(),
      fps: session.scanner.getFps(),
    }));
    session.tui.start();
  } else if (!mergedOptions.silent && !mergedOptions.proxy && !process.stdin.isTTY) {
    logger.warn('TTY not available, TUI disabled. Use --silent for non-interactive mode.');
  }

  // Start WebUI if enabled
  if (mergedOptions.webui) {
    session.webui = new WebUIServer(mergedOptions.webuiPort, mergedOptions.target);
    setupWebUIEvents(session);
  }

  // Print startup message (only when not using TUI)
  if (!useTUI) {
    logger.info(`Starting scan of ${mergedOptions.target}`);
  }

  // Disable logger after TUI starts to prevent display corruption
  // But allow initial messages to be logged first
  if (useTUI) {
    logger.setLevel(LogLevel.SILENT);
  }

  try {
    // Start WebSocket server
    session.wsServer = new WebSocketServer(mergedOptions.port);
    await session.wsServer.start();
    logger.info(`WebSocket server listening on port ${mergedOptions.port}`);

    // Handle browser connections
    session.wsServer.on('connection', (client) => {
      logger.info('Browser connected');

      // Add client to session for overlay toggle
      session.browserClients.add(client);

      handleBrowserMessages(client, (message: BrowserMessage) => {
        switch (message.type) {
          case 'render':
            // Forward render info to scanner
            session.scanner.addRender(message.payload);
            break;
          case 'fps':
            session.scanner.recordFps(message.payload);
            break;
          case 'ready':
            if (message.payload.reactVersion.startsWith('unknown')) {
              logger.info('Browser script ready, waiting for React to load');
            } else {
              logger.info(`React detected: ${message.payload.reactVersion}`);
            }
            // Send start command
            client.send(JSON.stringify({ type: 'start' }));
            // Overlay colours use the same thresholds as the scan
            client.send(
              JSON.stringify({
                type: 'config',
                payload: {
                  thresholds: {
                    warning: mergedOptions.thresholdWarning,
                    critical: mergedOptions.thresholdCritical,
                  },
                },
              })
            );
            // Send current overlay state
            client.send(
              JSON.stringify({
                type: 'toggle-overlay',
                payload: { enabled: session.overlayEnabled },
              })
            );
            break;
          case 'error':
            logger.error('Browser error:', (message.payload as { message: string }).message);
            break;
        }
      });

      client.on('close', () => {
        logger.info('Browser disconnected');
        session.browserClients.delete(client);
      });
    });

    // Start the scanner
    session.scanner.start();

    // Start WebUI server if enabled
    if (session.webui) {
      await session.webui.start();
      session.webui.setScanning(true);
      const webuiUrl = session.webui.getUrl();
      logger.info(`WebUI dashboard: ${webuiUrl}`);

      // Open WebUI dashboard in default browser
      openBrowser(webuiUrl);

      // Note: Puppeteer will still launch below to open the target URL with injection
      logger.info('WebUI dashboard opened, Puppeteer will open target URL next...');
    }

    // Check if proxy mode
    if (mergedOptions.proxy) {
      // Proxy mode - user opens the proxied app in their own browser
      const proxyPort = mergedOptions.port + 1;
      session.proxy = new ProxyServer({
        target: mergedOptions.target,
        port: proxyPort,
        wsPort: mergedOptions.port,
        injectionScript: await loadInjectionScript(mergedOptions.port),
      });
      await session.proxy.start();
      const targetUrl = new URL(mergedOptions.target);
      const proxyUrl = session.proxy.getProxyUrl();
      const proxiedPage = `${proxyUrl}${targetUrl.pathname}${targetUrl.search}`;

      // eslint-disable-next-line no-console
      console.log('');
      // eslint-disable-next-line no-console
      console.log(
        colors.cyan +
          colors.bold +
          '╔═══════════════════════════════════════════════════════════╗' +
          colors.reset
      );
      // eslint-disable-next-line no-console
      console.log(
        colors.cyan +
          colors.bold +
          '║                    PROXY MODE ACTIVE                      ║' +
          colors.reset
      );
      // eslint-disable-next-line no-console
      console.log(
        colors.cyan +
          colors.bold +
          '╚═══════════════════════════════════════════════════════════╝' +
          colors.reset
      );
      // eslint-disable-next-line no-console
      console.log('');
      // eslint-disable-next-line no-console
      console.log(
        `  Open ${colors.cyan}${proxiedPage}${colors.reset} (proxies ${mergedOptions.target}) in any browser.`
      );
      // eslint-disable-next-line no-console
      console.log('');
      // eslint-disable-next-line no-console
      console.log('  Or add this script to your HTML before React loads:');
      // eslint-disable-next-line no-console
      console.log('');
      // eslint-disable-next-line no-console
      console.log(
        colors.yellow +
          `  <script src="${proxyUrl}/__reactcheck__/scanner.js"></script>` +
          colors.reset
      );
      // eslint-disable-next-line no-console
      console.log('');
      // eslint-disable-next-line no-console
      console.log(`  Press ${colors.bold}Ctrl+C${colors.reset} to stop scanning`);
      // eslint-disable-next-line no-console
      console.log('');
    } else {
      // Browser mode - Puppeteer availability was checked before the TUI started
      // Get injection script
      const injectionScript = await loadInjectionScript(mergedOptions.port);

      // Launch browser
      session.browser = new BrowserLauncher({
        url: mergedOptions.target,
        headless: mergedOptions.headless,
        wsPort: mergedOptions.port,
      });

      session.browser.setInjectionScript(injectionScript);

      session.browser.on('console', ({ type, text }) => {
        // Log all ReactCheck messages and errors
        if (text.includes('[ReactCheck]') || text.includes('ReactCheck') || type === 'error') {
          logger.info(`Browser [${type}]: ${text}`);
        }
      });

      session.browser.on('error', (error) => {
        logger.error('Browser error:', error.message);
      });

      logger.info('Launching Puppeteer browser for target URL...');
      await session.browser.launch();
      logger.info('Puppeteer browser launched successfully, now scanning target...');
    }

    // Wait based on mode
    if (mergedOptions.duration) {
      // Wait for specified duration; in the TUI, q / Ctrl+C ends the scan early
      const durationMs = mergedOptions.duration * 1000;
      let durationTimer: ReturnType<typeof setTimeout> | undefined;
      const elapsed = new Promise<void>((resolve) => {
        durationTimer = setTimeout(resolve, durationMs);
      });
      await (session.tui ? Promise.race([elapsed, waitForQuit(session)]) : elapsed);
      clearTimeout(durationTimer);
      session.active = false;
    } else if (session.tui) {
      // Wait for TUI quit event
      await waitForQuit(session);
    } else {
      // Watch mode or interactive - wait for signal
      await waitForSignal();
      session.active = false;
    }

    // Cleanup
    await cleanupSession(session);

    // Generate report if requested
    if (mergedOptions.report) {
      const report = generateReport(session);
      await saveReport(report, mergedOptions);
    }

    // Print summary
    printSummary(session);

    // Print fix suggestions if requested
    if (mergedOptions.fix && !mergedOptions.silent) {
      printFixSuggestions(session.scanner.getSuggestions());
    }

    // Return exit code based on issues found
    const summary = session.scanner.getSummary();
    return summary.criticalIssues > 0 ? 1 : 0;
  } catch (error) {
    await cleanupSession(session);
    // The TUI (now closed) silenced the logger; the error must be visible
    if (useTUI) {
      logger.setLevel(LogLevel.INFO);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);

    // Provide helpful error messages for common issues
    if (errorMessage.includes('ERR_CONNECTION_REFUSED')) {
      logger.error(`Could not connect to ${mergedOptions.target}`);
      logger.info('Make sure your React application is running at that address.');
      logger.info('Example: npm start  or  npm run dev');
    } else if (errorMessage.includes('EADDRINUSE')) {
      logger.error(`Port ${mergedOptions.port} is already in use`);
      logger.info('Try using a different port with --port <number>');
    } else if (errorMessage.includes('ERR_CERT')) {
      logger.error('SSL certificate error');
      logger.info('ReactCheck now supports self-signed certificates by default.');
    } else {
      logger.error('Scan failed:', errorMessage);
    }

    return 2;
  }
}

/**
 * Cleanup session resources
 */
async function cleanupSession(session: ScanSession): Promise<void> {
  // Stop scanner
  session.scanner.stop();

  // Stop TUI
  if (session.tui) {
    session.tui.stop();
  }

  // Stop WebUI
  if (session.webui) {
    session.webui.stop();
  }

  // Close browser
  if (session.browser) {
    await session.browser.close();
  }

  // Stop proxy server
  if (session.proxy) {
    await session.proxy.stop();
    session.proxy = null;
  }

  // Stop WebSocket server
  if (session.wsServer) {
    await session.wsServer.stop();
  }
}

/**
 * Set up scanner event handlers
 */
function setupScannerEvents(session: ScanSession): void {
  const { scanner } = session;

  scanner.on('render', () => {
    // Access session.tui directly to get current value (not snapshot from destructuring)
    if (session.tui) {
      const snapshot = scanner.getSnapshot();
      const summary = scanner.getSummary();
      session.tui.update({
        components: snapshot,
        summary: summary,
        fps: scanner.getFps(),
      });
    }
  });

  scanner.on('chain', (chain) => {
    session.chains.push(chain);
    if (session.tui) {
      session.tui.update({ chains: session.chains.slice(-10) });
    }
  });

  scanner.on('fix', (suggestion) => {
    // One entry per component and fix; a newer suggestion replaces the old one
    // so its numbers and severity stay current
    const index = session.suggestions.findIndex(
      (s) => s.componentName === suggestion.componentName && s.fix === suggestion.fix
    );
    if (index === -1) {
      session.suggestions.push(suggestion);
    } else {
      session.suggestions[index] = suggestion;
    }
    if (session.tui) {
      session.tui.update({ suggestions: session.suggestions });
    }
  });

  scanner.on('fps-drop', (fps) => {
    if (session.options.verbose) {
      logger.warn(`FPS dropped to ${fps}`);
    }
  });

  scanner.on('severityChange', ({ component, to }) => {
    if (session.options.verbose && to === 'critical') {
      logger.warn(`Component ${component} reached critical severity`);
    }
  });
}

/**
 * Set up TUI event handlers
 */
function setupTUIEvents(session: ScanSession): void {
  const { tui, scanner } = session;
  if (!tui) return;

  tui.on('togglePause', () => {
    if (scanner.isRunning()) {
      scanner.stop();
      tui.update({ paused: true });
    } else {
      scanner.start();
      tui.update({ paused: false });
    }
  });

  tui.on('generateReport', () => {
    const report = generateReport(session);
    saveReport(report, session.options).catch((error: unknown) => {
      logger.error(
        'Failed to save report:',
        error instanceof Error ? error.message : String(error)
      );
    });
  });

  tui.on('selectComponent', (component) => {
    // Analyze component for suggestions
    scanner.analyzeComponent(component.name);
    session.suggestions = scanner.getSuggestions();
    tui.update({ suggestions: session.suggestions });
  });

  tui.on('toggleOverlay', () => {
    // Toggle overlay state
    session.overlayEnabled = !session.overlayEnabled;
    tui.update({ overlayEnabled: session.overlayEnabled });

    // Send toggle message to all connected browsers
    const message = JSON.stringify({
      type: 'toggle-overlay',
      payload: { enabled: session.overlayEnabled },
    });

    for (const client of session.browserClients) {
      try {
        client.send(message);
      } catch {
        // Client may have disconnected
      }
    }
  });
}

/**
 * Wait for TUI quit event
 */
async function waitForQuit(session: ScanSession): Promise<void> {
  return new Promise((resolve) => {
    if (session.tui) {
      session.tui.on('quit', () => {
        session.active = false;
        resolve();
      });
    }
  });
}

/**
 * Wait for interrupt signal or user input
 */
async function waitForSignal(): Promise<void> {
  return new Promise((resolve) => {
    // On Windows, SIGINT/SIGTERM may not work reliably
    // Also listen for stdin close
    process.once('SIGINT', () => resolve());
    process.once('SIGTERM', () => resolve());

    // Keep process alive by preventing stdin from ending
    if (process.stdin.isTTY) {
      process.stdin.resume();
    }

    // Also resolve on stdin end (Ctrl+C on Windows)
    process.stdin.once('end', () => resolve());
  });
}

/**
 * Generate session report
 */
function generateReport(session: ScanSession): SessionReport {
  const { scanner, options, chains } = session;
  const exported = scanner.export();
  // Suggestions are regenerated from the final stats, not the ones captured mid-scan
  const suggestions = exported.suggestions;
  session.suggestions = suggestions;

  const sessionInfo: SessionInfo = {
    url: options.target,
    duration: scanner.getSessionDuration(),
    timestamp: formatDate(new Date(session.startTime)),
    id: session.id,
  };

  return {
    version: VERSION,
    generated: formatDate(),
    session: sessionInfo,
    summary: exported.stats.summary,
    components: exported.stats.components,
    chains,
    timeline: [], // Would be populated by scanner events
    framework: null, // Would be populated by framework detection
    suggestions,
  };
}

/**
 * Save report to files
 */
async function saveReport(report: SessionReport, options: ScanOptions): Promise<void> {
  const { ensureDir, writeTextFile, joinPath } = await import('../../utils/fs.js');
  const { generateHTMLReport } = await import('../../report/html.js');
  const { generateJSONReport } = await import('../../report/json.js');
  const { generateMarkdownReport } = await import('../../report/markdown.js');

  await ensureDir(options.output);

  const timestamp = Date.now();
  const formats = options.formats;

  for (const format of formats) {
    let content: string;
    let extension: string;

    switch (format) {
      case 'html':
        content = generateHTMLReport(report);
        extension = 'html';
        break;
      case 'json':
        content = generateJSONReport(report);
        extension = 'json';
        break;
      case 'md':
        content = generateMarkdownReport(report);
        extension = 'md';
        break;
      default:
        continue;
    }

    const filename = `reactcheck-report-${timestamp}.${extension}`;
    const filepath = joinPath(options.output, filename);
    await writeTextFile(filepath, content);
    logger.info(`Report saved: ${filepath}`);
  }
}

/**
 * Print session summary
 */
function printSummary(session: ScanSession): void {
  const { scanner, options } = session;
  const summary = scanner.getSummary();
  const duration = scanner.getSessionDuration();

  // eslint-disable-next-line no-console
  console.log('');
  // eslint-disable-next-line no-console
  console.log(colors.bold + '═'.repeat(50) + colors.reset);
  // eslint-disable-next-line no-console
  console.log(colors.bold + '  ReactCheck Scan Summary' + colors.reset);
  // eslint-disable-next-line no-console
  console.log(colors.bold + '═'.repeat(50) + colors.reset);
  // eslint-disable-next-line no-console
  console.log('');
  // eslint-disable-next-line no-console
  console.log(`  Target:     ${options.target}`);
  // eslint-disable-next-line no-console
  console.log(`  Duration:   ${formatDuration(duration)}`);
  // eslint-disable-next-line no-console
  console.log('');
  // eslint-disable-next-line no-console
  console.log(`  Components: ${summary.totalComponents}`);
  // eslint-disable-next-line no-console
  console.log(`  Renders:    ${summary.totalRenders}`);
  // eslint-disable-next-line no-console
  console.log(`  Avg FPS:    ${summary.avgFps}`);
  // eslint-disable-next-line no-console
  console.log('');

  if (summary.criticalIssues > 0) {
    // eslint-disable-next-line no-console
    console.log(semantic.critical(`  🔴 Critical Issues: ${summary.criticalIssues}`));
  }
  if (summary.warnings > 0) {
    // eslint-disable-next-line no-console
    console.log(semantic.warning(`  🟡 Warnings: ${summary.warnings}`));
  }
  // eslint-disable-next-line no-console
  console.log(semantic.healthy(`  🟢 Healthy: ${summary.healthy}`));
  // eslint-disable-next-line no-console
  console.log('');
}

/**
 * Print fix suggestions
 */
function printFixSuggestions(suggestions: FixSuggestion[]): void {
  if (suggestions.length === 0) {
    // eslint-disable-next-line no-console
    console.log(colors.gray + '  No fix suggestions.' + colors.reset);
    return;
  }

  // eslint-disable-next-line no-console
  console.log(colors.bold + '  Fix Suggestions:' + colors.reset);
  // eslint-disable-next-line no-console
  console.log('');

  const criticals = suggestions.filter((s) => s.severity === 'critical');
  const warnings = suggestions.filter((s) => s.severity === 'warning');

  const toShow = [...criticals.slice(0, 3), ...warnings.slice(0, 2)];

  for (const suggestion of toShow) {
    const color = suggestion.severity === 'critical' ? colors.red : colors.yellow;
    // eslint-disable-next-line no-console
    console.log(`  ${color}${suggestion.componentName}${colors.reset}: ${suggestion.fix}`);
    // eslint-disable-next-line no-console
    console.log(`    ${colors.gray}${suggestion.issue}${colors.reset}`);
    // eslint-disable-next-line no-console
    console.log('');
  }

  if (suggestions.length > toShow.length) {
    // eslint-disable-next-line no-console
    console.log(
      colors.gray +
        `  ... and ${suggestions.length - toShow.length} more suggestions` +
        colors.reset
    );
    // eslint-disable-next-line no-console
    console.log('');
  }
}

/**
 * Set up WebUI event handlers
 */
function setupWebUIEvents(session: ScanSession): void {
  const { scanner, webui } = session;
  if (!webui) return;

  // Throttle WebUI updates to prevent flooding
  let lastBroadcast = 0;
  const BROADCAST_INTERVAL = 500; // Only broadcast every 500ms

  // Forward scanner events to WebUI
  scanner.on('render', (render: RenderInfo) => {
    webui.addRenderEvent(render);

    // Throttle summary/component updates
    const now = Date.now();
    if (now - lastBroadcast >= BROADCAST_INTERVAL) {
      lastBroadcast = now;
      webui.updateSummary(scanner.getSummary());
      webui.updateComponents(scanner.getSnapshot());
      webui.updateFps(scanner.getFps());
    }
  });

  scanner.on('chain', (chain) => {
    webui.addChain(chain);
  });

  scanner.on('severityChange', ({ component }) => {
    const stats = scanner.getSnapshot().find((c) => c.name === component);
    if (stats) {
      webui.updateComponent(stats);
    }
  });
}

/**
 * Open browser with URL
 */
function openBrowser(url: string): void {
  const platform = process.platform;
  let command: string;

  switch (platform) {
    case 'darwin':
      command = `open "${url}"`;
      break;
    case 'win32':
      command = `start "" "${url}"`;
      break;
    default:
      command = `xdg-open "${url}"`;
      break;
  }

  exec(command, (error) => {
    if (error) {
      logger.debug(`Failed to open browser: ${error.message}`);
    }
  });
}
