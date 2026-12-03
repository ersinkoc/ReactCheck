/**
 * Regression: close() called while launch() was still waiting for Puppeteer
 * found no browser to close, so the browser that launch() then received
 * stayed open (and isOpen() reported true) after close() had resolved.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

interface FakeBrowser {
  closed: boolean;
  readonly connected: boolean;
  pages(): Promise<unknown[]>;
  newPage(): Promise<unknown>;
  close(): Promise<void>;
}

const state: { launchGate: Promise<void> | null; browsers: FakeBrowser[] } = {
  launchGate: null,
  browsers: [],
};

function fakeBrowser(): FakeBrowser {
  const page = Object.assign(new EventEmitter(), {
    mainFrame: () => null,
    url: () => 'about:blank',
    goto: () => Promise.resolve(null),
    evaluateOnNewDocument: () => Promise.resolve(),
  });
  const browser: FakeBrowser = {
    closed: false,
    get connected() {
      return !browser.closed;
    },
    pages: () => Promise.resolve([page]),
    newPage: () => Promise.resolve(page),
    close: () => {
      browser.closed = true;
      return Promise.resolve();
    },
  };
  state.browsers.push(browser);
  return browser;
}

vi.mock('../../../src/server/puppeteer-loader.js', () => ({
  loadPuppeteer: () =>
    Promise.resolve({
      launch: async () => {
        if (state.launchGate) {
          await state.launchGate;
        }
        return fakeBrowser();
      },
    }),
}));

const { BrowserLauncher } = await import('../../../src/server/browser.js');

describe('BrowserLauncher close() during launch()', () => {
  beforeEach(() => {
    state.launchGate = null;
    state.browsers = [];
  });

  it('closes the browser when close() follows a completed launch()', async () => {
    const launcher = new BrowserLauncher({ url: 'http://127.0.0.1:1' });
    await launcher.launch();
    expect(launcher.isOpen()).toBe(true);

    await launcher.close();
    expect(state.browsers.map((b) => b.closed)).toEqual([true]);
    expect(launcher.isOpen()).toBe(false);
  });

  it('closes a browser that finishes launching after close()', async () => {
    let release!: () => void;
    state.launchGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const launcher = new BrowserLauncher({ url: 'http://127.0.0.1:1' });
    launcher.on('error', () => undefined);

    const launching = launcher.launch();
    await launcher.close();
    release();

    await expect(launching).rejects.toThrow('Browser was closed while launching');
    expect(state.browsers.map((b) => b.closed)).toEqual([true]);
    expect(launcher.isOpen()).toBe(false);
  });

  it('can be launched again after an abandoned launch', async () => {
    let release!: () => void;
    state.launchGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const launcher = new BrowserLauncher({ url: 'http://127.0.0.1:1' });
    launcher.on('error', () => undefined);
    const abandoned = launcher.launch();
    await launcher.close();
    release();
    await expect(abandoned).rejects.toThrow();

    state.launchGate = null;
    await launcher.launch();
    expect(launcher.isOpen()).toBe(true);
    await launcher.close();
    expect(state.browsers.map((b) => b.closed)).toEqual([true, true]);
  });
});
