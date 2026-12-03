/**
 * Browser launcher using Puppeteer
 * @packageDocumentation
 */

import { EventEmitter } from '../utils/event-emitter.js';
import { Logger, LogLevel } from '../utils/logger.js';
import { loadPuppeteer } from './puppeteer-loader.js';
// Puppeteer types are used for the private fields only: the public declarations
// must not import 'puppeteer', an optional peer dependency (TS2307 without it).
import type { Browser, Page, PuppeteerNode } from 'puppeteer';

const logger = new Logger({ prefix: 'browser', level: LogLevel.INFO });

/**
 * Browser launch options
 */
export interface BrowserLaunchOptions {
  /** URL to navigate to */
  url: string;
  /** Run in headless mode */
  headless?: boolean;
  /** Browser window width */
  width?: number;
  /** Browser window height */
  height?: number;
  /** WebSocket port for injection */
  wsPort?: number;
  /** Additional Chrome arguments */
  args?: string[];
  /** Slow down operations by specified ms */
  slowMo?: number;
  /** Timeout for operations in ms */
  timeout?: number;
}

/**
 * Browser events
 */
export interface BrowserEvents {
  /** Index signature for EventMap compatibility */
  [key: string]: unknown;
  /** Browser launched successfully */
  launched: void;
  /** Page navigated */
  navigated: { url: string };
  /** Page loaded */
  loaded: void;
  /** Console message from page */
  console: { type: string; text: string };
  /** Error occurred */
  error: Error;
  /** Browser closed */
  closed: void;
}

/**
 * The commonly used part of Puppeteer's `Page`, typed structurally so that the
 * package's types work without Puppeteer installed. For the full API pass
 * Puppeteer's type: `launcher.getPage<import('puppeteer').Page>()`.
 */
export interface PuppeteerPageLike {
  /** Navigate to a URL */
  goto(url: string, options?: Record<string, unknown>): Promise<unknown>;
  /** Click the first element matching a selector */
  click(selector: string, options?: Record<string, unknown>): Promise<void>;
  /** Type text into the element matching a selector */
  type(selector: string, text: string, options?: Record<string, unknown>): Promise<void>;
  /** Focus the element matching a selector */
  focus(selector: string): Promise<void>;
  /** Hover the element matching a selector */
  hover(selector: string): Promise<void>;
  /** Wait for an element matching a selector */
  waitForSelector(selector: string, options?: Record<string, unknown>): Promise<unknown>;
  /** Evaluate a function or expression in the page */
  evaluate<T>(fn: string | (() => T)): Promise<T>;
  /** Take a screenshot */
  screenshot(options?: Record<string, unknown>): Promise<unknown>;
  /** Reload the page */
  reload(options?: Record<string, unknown>): Promise<unknown>;
  /** Current URL */
  url(): string;
  /** Close the page */
  close(): Promise<void>;
}

/**
 * The commonly used part of Puppeteer's `Browser` (see {@link PuppeteerPageLike})
 */
export interface PuppeteerBrowserLike {
  /** Whether the browser is still connected */
  readonly connected: boolean;
  /** Open a new page */
  newPage(): Promise<PuppeteerPageLike>;
  /** Close the browser */
  close(): Promise<void>;
}

/**
 * Browser launcher wrapper around Puppeteer
 */
export class BrowserLauncher extends EventEmitter<BrowserEvents> {
  /** Puppeteer browser instance */
  private browser: Browser | null = null;

  /** Active page */
  private page: Page | null = null;

  /** Launch options */
  private options: Required<BrowserLaunchOptions>;

  /** Injection script */
  private injectionScript: string | null = null;

  /** Bumped by close(), so a launch() still pending at that point is abandoned */
  private generation = 0;

  /**
   * Create a new browser launcher
   * @param options - Launch options
   */
  constructor(options: BrowserLaunchOptions) {
    super();
    this.options = {
      url: options.url,
      headless: options.headless ?? false,
      width: options.width ?? 1280,
      height: options.height ?? 800,
      wsPort: options.wsPort ?? 3099,
      args: options.args ?? [],
      slowMo: options.slowMo ?? 0,
      timeout: options.timeout ?? 30000,
    };
  }

  /**
   * Set the injection script
   * @param script - Script to inject before page loads
   */
  setInjectionScript(script: string): void {
    this.injectionScript = script;
  }

  /**
   * Launch the browser
   */
  async launch(): Promise<void> {
    const generation = this.generation;
    try {
      // Puppeteer is an optional peer: resolve it next to the package or from
      // the directory the CLI installs it into
      const puppeteer = (await loadPuppeteer()) as PuppeteerNode | null;
      if (!puppeteer) {
        throw new Error('Puppeteer is not installed. Install it with: npm install puppeteer');
      }

      // Build launch arguments
      const args = [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--ignore-certificate-errors',
        '--ignore-certificate-errors-spki-list',
        `--window-size=${this.options.width},${this.options.height}`,
        ...this.options.args,
      ];

      // Launch browser
      const browser = await puppeteer.launch({
        headless: this.options.headless,
        args,
        slowMo: this.options.slowMo,
        defaultViewport: {
          width: this.options.width,
          height: this.options.height,
        },
      });
      // close() ran while Chromium was starting and found nothing to close:
      // close this browser instead of keeping it open behind the caller's back
      if (generation !== this.generation) {
        await browser.close();
        throw new Error('Browser was closed while launching');
      }
      this.browser = browser;

      // Get first page or create new one
      const pages = await this.browser.pages();
      this.page = pages[0] ?? (await this.browser.newPage());

      // Set up page event handlers
      this.setupPageHandlers();

      // Inject script before navigation if provided
      // Note: The injection script already contains the port configuration
      if (this.injectionScript) {
        logger.debug('Injecting ReactCheck script into page...');
        await this.page.evaluateOnNewDocument(this.injectionScript);
        logger.debug('Injection script registered');
      }

      this.emit('launched', undefined);
      logger.info('Browser launched');

      // Navigate to URL
      await this.navigate(this.options.url);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.emit('error', err);
      throw err;
    }
  }

  /**
   * Set up page event handlers
   */
  private setupPageHandlers(): void {
    if (!this.page) return;

    // Console messages
    this.page.on('console', (msg) => {
      this.emit('console', {
        type: msg.type(),
        text: msg.text(),
      });
    });

    // Page errors
    this.page.on('pageerror', (error) => {
      // A page can throw any value (`throw 'x'`); listeners always get an Error
      this.emit('error', error instanceof Error ? error : new Error(String(error)));
    });

    // Navigation
    this.page.on('framenavigated', (frame) => {
      if (frame === this.page?.mainFrame()) {
        this.emit('navigated', { url: frame.url() });
      }
    });

    // Load
    this.page.on('load', () => {
      this.emit('loaded', undefined);
    });
  }

  /**
   * Navigate to a URL with retry support
   * @param url - URL to navigate to
   * @param retries - Number of retries (default: 3)
   * @param retryDelay - Delay between retries in ms (default: 2000)
   */
  async navigate(url: string, retries: number = 3, retryDelay: number = 2000): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not launched');
    }

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        await this.page.goto(url, {
          waitUntil: 'networkidle2',
          timeout: this.options.timeout,
        });

        this.emit('navigated', { url });
        logger.info(`Navigated to ${url}`);
        return;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.emit('error', lastError);

        // Check if it's a connection refused error - target might not be ready
        if (lastError.message.includes('ERR_CONNECTION_REFUSED') && attempt < retries) {
          logger.warn(`Connection refused, retrying in ${retryDelay}ms... (${attempt}/${retries})`);
          await new Promise((resolve) => setTimeout(resolve, retryDelay));
          continue;
        }

        throw lastError;
      }
    }

    throw lastError ?? new Error('Navigation failed');
  }

  /**
   * Execute script in page context
   * @param script - Script to execute
   * @returns Script result
   */
  async evaluate<T>(script: string | (() => T)): Promise<T> {
    if (!this.page) {
      throw new Error('Browser not launched');
    }

    return this.page.evaluate(script);
  }

  /**
   * Wait for selector
   * @param selector - CSS selector
   * @param timeout - Timeout in ms
   */
  async waitForSelector(selector: string, timeout?: number): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not launched');
    }

    await this.page.waitForSelector(selector, {
      timeout: timeout ?? this.options.timeout,
    });
  }

  /**
   * Take a screenshot
   * @param path - File path to save screenshot
   */
  async screenshot(path: string): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not launched');
    }

    await this.page.screenshot({ path, fullPage: true });
    logger.info(`Screenshot saved to ${path}`);
  }

  /**
   * Reload the page
   */
  async reload(): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not launched');
    }

    await this.page.reload({ waitUntil: 'networkidle2' });
  }

  /**
   * Get current URL
   * @returns Current page URL
   */
  getUrl(): string | null {
    return this.page?.url() ?? null;
  }

  /**
   * Close the browser
   */
  async close(): Promise<void> {
    this.generation++;
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
      this.emit('closed', undefined);
      logger.info('Browser closed');
    }
  }

  /**
   * Check if browser is open
   * @returns true if browser is open
   */
  isOpen(): boolean {
    return this.browser !== null && this.browser.connected;
  }

  /**
   * Get the page instance (for advanced usage). The return type is a
   * structural subset of Puppeteer's `Page`; pass the real type for the full
   * API: `getPage<import('puppeteer').Page>()`.
   * @returns Puppeteer page or null
   */
  getPage<TPage = PuppeteerPageLike>(): TPage | null {
    return this.page as TPage | null;
  }

  /**
   * Get the browser instance (for advanced usage); see {@link getPage}
   * @returns Puppeteer browser or null
   */
  getBrowser<TBrowser = PuppeteerBrowserLike>(): TBrowser | null {
    return this.browser as TBrowser | null;
  }
}

/**
 * Check if Puppeteer is available
 * @returns true if Puppeteer can be imported
 */
export async function isPuppeteerAvailable(): Promise<boolean> {
  return (await loadPuppeteer()) !== null;
}
