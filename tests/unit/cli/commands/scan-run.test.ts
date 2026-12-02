/**
 * runScanCommand exit paths with the browser, WebSocket server and TUI replaced
 * by fakes (no Chrome, no ports, no terminal).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserMessage, RenderInfo } from '../../../../src/types.js';
import type * as ConfigModule from '../../../../src/cli/config.js';

const h = vi.hoisted(() => ({
  tuis: [] as Array<{
    started: boolean;
    stopped: boolean;
    emit: (event: 'quit', data: undefined) => void;
  }>,
  browserClosed: false,
  wsStarted: false,
  wsStopped: false,
  launchError: null as Error | null,
  puppeteer: true,
  messageHandler: null as ((message: BrowserMessage) => void) | null,
  server: null as { emit: (event: 'connection', client: unknown) => void } | null,
}));

vi.mock('../../../../src/cli/tui/index.js', async () => {
  const { EventEmitter } = await import('../../../../src/utils/event-emitter.js');
  class FakeTUI extends EventEmitter<{ [key: string]: unknown; quit: undefined }> {
    started = false;
    stopped = false;
    constructor() {
      super();
      h.tuis.push(this);
    }
    setDataProvider(): void {}
    start(): void {
      this.started = true;
    }
    stop(): void {
      this.stopped = true;
    }
    update(): void {}
  }
  return { TUI: FakeTUI };
});

vi.mock('../../../../src/server/browser.js', async () => {
  const { EventEmitter } = await import('../../../../src/utils/event-emitter.js');
  class FakeBrowser extends EventEmitter<{ [key: string]: unknown }> {
    setInjectionScript(): void {}
    launch(): Promise<void> {
      return h.launchError ? Promise.reject(h.launchError) : Promise.resolve();
    }
    close(): Promise<void> {
      h.browserClosed = true;
      return Promise.resolve();
    }
  }
  return { BrowserLauncher: FakeBrowser, isPuppeteerAvailable: () => Promise.resolve(h.puppeteer) };
});

vi.mock('../../../../src/server/websocket.js', async () => {
  const { EventEmitter } = await import('../../../../src/utils/event-emitter.js');
  class FakeWS extends EventEmitter<{ [key: string]: unknown }> {
    constructor() {
      super();
      h.server = this;
    }
    start(): Promise<void> {
      h.wsStarted = true;
      return Promise.resolve();
    }
    stop(): Promise<void> {
      h.wsStopped = true;
      return Promise.resolve();
    }
  }
  return {
    WebSocketServer: FakeWS,
    handleBrowserMessages: (_client: unknown, handler: (message: BrowserMessage) => void): void => {
      h.messageHandler = handler;
    },
  };
});

vi.mock('../../../../src/server/inject-script.js', () => ({
  loadInjectionScript: () => Promise.resolve(''),
}));

vi.mock('../../../../src/cli/config.js', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    loadConfig: () =>
      Promise.resolve({ config: actual.getDefaultConfig(), configPath: null, fromFile: false }),
  };
});

import { parseArgs } from '../../../../src/cli/args.js';
import { runScanCommand } from '../../../../src/cli/commands/scan.js';

/** Let pending promise callbacks run (no timers involved) */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 200; i++) await Promise.resolve();
}

describe('runScanCommand', () => {
  let dir: string;
  let ttyDescriptor: PropertyDescriptor | undefined;

  const setTTY = (value: boolean): void => {
    Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'reactcheck-scan-'));
    ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    h.tuis.length = 0;
    h.browserClosed = false;
    h.wsStarted = false;
    h.wsStopped = false;
    h.launchError = null;
    h.puppeteer = true;
    h.messageHandler = null;
    h.server = null;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (ttyDescriptor) {
      Object.defineProperty(process.stdin, 'isTTY', ttyDescriptor);
    } else {
      delete (process.stdin as { isTTY?: boolean }).isTTY;
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it('ends a --duration scan early when the TUI quits (q / Ctrl+C) and still writes the report', async () => {
    setTTY(true);
    const run = runScanCommand(
      parseArgs([
        'http://localhost:3000',
        '--duration',
        '3600',
        '--format',
        'json',
        '--output',
        dir,
      ])
    );
    await flushMicrotasks();
    const tui = h.tuis[0];
    expect(tui?.started).toBe(true);
    expect(h.browserClosed).toBe(false);

    // The one-hour duration timer is never advanced
    tui?.emit('quit', undefined);
    await flushMicrotasks();
    expect(h.browserClosed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    vi.useRealTimers();
    await expect(run).resolves.toBe(0);
    expect(tui?.stopped).toBe(true);
    expect(h.wsStopped).toBe(true);
    expect(readdirSync(dir).filter((f) => f.endsWith('.json'))).toHaveLength(1);
  });

  it('ends a --duration scan when the duration elapses', async () => {
    setTTY(false);
    const run = runScanCommand(
      parseArgs([
        'http://localhost:3000',
        '--silent',
        '--duration',
        '5',
        '--format',
        'md',
        '--output',
        dir,
      ])
    );
    await flushMicrotasks();
    expect(h.browserClosed).toBe(false);

    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    await expect(run).resolves.toBe(0);
    expect(h.browserClosed).toBe(true);
    expect(readdirSync(dir).filter((f) => f.endsWith('.md'))).toHaveLength(1);
  });

  it('exits with 1 when the scan found critical issues', async () => {
    setTTY(false);
    const run = runScanCommand(
      parseArgs([
        'http://localhost:3000',
        '--silent',
        '--duration',
        '5',
        '--threshold-warning',
        '1',
        '--threshold-critical',
        '2',
      ])
    );
    await flushMicrotasks();

    // A browser connects and reports renders
    h.server?.emit('connection', { send: vi.fn(), on: vi.fn() });
    expect(h.messageHandler).not.toBeNull();
    for (let i = 1; i <= 5; i++) {
      const payload: RenderInfo = {
        componentName: 'Hot',
        renderCount: i,
        renderTime: 1,
        phase: 'update',
        necessary: false,
        timestamp: Date.now(),
      };
      h.messageHandler?.({ type: 'render', payload });
    }

    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    await expect(run).resolves.toBe(1);
  });

  it('exits with 2 when Puppeteer is missing outside an interactive terminal', async () => {
    setTTY(false);
    h.puppeteer = false;
    await expect(runScanCommand(parseArgs(['http://localhost:3000', '--silent']))).resolves.toBe(2);
    expect(h.wsStarted).toBe(false);
  });

  it('exits with 2 and releases the WebSocket server when the browser cannot open the target', async () => {
    setTTY(false);
    h.launchError = new Error('net::ERR_CONNECTION_REFUSED at http://localhost:3000');
    await expect(runScanCommand(parseArgs(['http://localhost:3000', '--silent']))).resolves.toBe(2);
    expect(h.wsStarted).toBe(true);
    expect(h.wsStopped).toBe(true);
    expect(h.browserClosed).toBe(true);
  });
});
