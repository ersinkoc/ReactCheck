// @vitest-environment happy-dom
/**
 * Overlay cleanup and HTML escaping
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Overlay } from '../../../src/browser/overlay.js';

describe('Overlay', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.getElementById('reactcheck-overlay-host')?.remove();
  });

  it('removes its document-level drag listeners on destroy()', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const signals: AbortSignal[] = [];
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation(
      (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions
      ) => {
        if (typeof options === 'object' && options.signal) signals.push(options.signal);
        add(type, listener, options);
      }
    );

    const overlay = new Overlay();
    overlay.init();
    expect(signals.length).toBeGreaterThanOrEqual(2);
    expect(signals.every((s) => !s.aborted)).toBe(true);

    overlay.destroy();
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(document.getElementById('reactcheck-overlay-host')).toBeNull();
  });

  it('does not re-create itself after destroy() when init was waiting for document.body', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const body = document.body;
    Object.defineProperty(document, 'body', { configurable: true, get: () => null });
    const overlay = new Overlay();
    overlay.init(); // schedules a retry
    overlay.destroy();
    Object.defineProperty(document, 'body', { configurable: true, get: () => body });
    vi.advanceTimersByTime(2000);
    expect(document.getElementById('reactcheck-overlay-host')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('escapes component names and chain triggers rendered into the panel', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let root: ShadowRoot | null = null;
    const attach = HTMLElement.prototype.attachShadow;
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (
      this: HTMLElement,
      init: ShadowRootInit
    ) {
      root = attach.call(this, init);
      return root;
    });

    const overlay = new Overlay();
    overlay.init();
    const evil = '<img src=x onerror="window.__pwned=1">';
    overlay.addChain({
      trigger: evil,
      chain: [evil, 'Child'],
      depth: 2,
      totalRenders: 2,
      rootCause: evil,
      timestamp: Date.now(),
      isContextTriggered: false,
    });
    (overlay as unknown as { updateChainList: () => void }).updateChainList();

    const list = (root as ShadowRoot | null)?.getElementById('rc-chain-list');
    expect(list).toBeTruthy();
    expect(list!.querySelector('img')).toBeNull();
    expect(list!.textContent).toContain('<img src=x');
    overlay.destroy();
  });

  it('colours renders with the configured thresholds instead of fixed 20/50', () => {
    const at = (overlay: Overlay, renderCount: number): string =>
      (overlay as unknown as { getSeverity: (r: unknown) => string }).getSeverity({
        componentName: 'X',
        renderCount,
        renderTime: 0,
        phase: 'update',
        necessary: true,
        timestamp: 0,
      });
    const custom = new Overlay({ thresholds: { warning: 5, critical: 10 } });
    expect([at(custom, 4), at(custom, 5), at(custom, 9), at(custom, 10)]).toEqual([
      'healthy',
      'warning',
      'warning',
      'critical',
    ]);
    // defaults match the scanner: a count at the threshold reaches it
    const defaults = new Overlay();
    expect([at(defaults, 19), at(defaults, 20), at(defaults, 50)]).toEqual([
      'healthy',
      'warning',
      'critical',
    ]);
  });
});
