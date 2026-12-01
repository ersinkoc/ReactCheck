/**
 * Regression (1.3.2): a page can throw any value (`throw 'boom'`). Puppeteer
 * passes it to `pageerror` as is, and BrowserLauncher re-emitted it as its
 * `error` event, which is typed as Error. Non-Error values are now wrapped.
 */
import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { BrowserLauncher } from '../../../src/server/browser.js';

function launcherWithPage(): { launcher: BrowserLauncher; page: EventEmitter } {
  const launcher = new BrowserLauncher({ url: 'http://127.0.0.1:1' });
  const page = Object.assign(new EventEmitter(), { mainFrame: () => null });
  // The handlers are installed on the page launch() opens; use a stand-in page
  const internals = launcher as unknown as { page: unknown; setupPageHandlers(): void };
  internals.page = page;
  internals.setupPageHandlers();
  return { launcher, page };
}

describe('BrowserLauncher pageerror', () => {
  it('passes Error values through unchanged', () => {
    const { launcher, page } = launcherWithPage();
    const seen: unknown[] = [];
    launcher.on('error', (e) => seen.push(e));
    const err = new TypeError('bad');
    page.emit('pageerror', err);
    expect(seen).toEqual([err]);
  });

  it('wraps values that are not Errors', () => {
    const { launcher, page } = launcherWithPage();
    const seen: unknown[] = [];
    launcher.on('error', (e) => seen.push(e));
    page.emit('pageerror', 'boom');
    page.emit('pageerror', { code: 1 });
    expect(seen.map((e) => [e instanceof Error, (e as Error).message])).toEqual([
      [true, 'boom'],
      [true, '[object Object]'],
    ]);
  });
});
