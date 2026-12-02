// @vitest-environment happy-dom
/**
 * Browser injector: hook installation, single processing of each commit and
 * full cleanup on destroy().
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { installReactCheck, ReactCheckInjector } from '../../../src/browser/injector.js';
import type { BrowserMessage, WindowWithReactDevTools } from '../../../src/types.js';
import { commit, makeFiber } from './fiber-helpers.js';
import { FiberTag } from '../../../src/core/fiber.js';

/** Fake WebSocket that records sent messages and lets tests drive events */
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = FakeWebSocket.CONNECTING;
  sent: BrowserMessage[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as BrowserMessage);
  }
  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }
  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
  receive(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const tree = {
  name: 'Root',
  tag: FiberTag.HostRoot,
  children: [{ name: 'App', children: [{ name: 'Child', props: { a: 1 } }] }],
};

function freshWindow(): WindowWithReactDevTools {
  const win = window as WindowWithReactDevTools & { __REACTCHECK__?: unknown };
  delete win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  delete win.__REACTCHECK_INJECTED__;
  delete win.__REACTCHECK__;
  win.__REACTCHECK_PORT__ = 4321;
  return win;
}

describe('installReactCheck', () => {
  const originalWebSocket = globalThis.WebSocket;
  let injector: ReactCheckInjector | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    (globalThis as { WebSocket: unknown }).WebSocket = FakeWebSocket;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    injector?.destroy();
    injector = null;
    (globalThis as { WebSocket: unknown }).WebSocket = originalWebSocket;
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.getElementById('reactcheck-overlay-host')?.remove();
  });

  it('skips internal pages', () => {
    const win = { location: { href: 'about:blank' } } as unknown as WindowWithReactDevTools;
    expect(installReactCheck(win)).toBeNull();
  });

  it('installs once per page', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    expect(injector).toBeInstanceOf(ReactCheckInjector);
    expect(installReactCheck(win)).toBeNull();
  });

  it('processes each commit exactly once, also after the CLI sends "start" (regression: double counting)', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    const ws = FakeWebSocket.instances[0]!;
    expect(ws.url).toBe('ws://localhost:4321');
    ws.open();
    ws.receive({ type: 'start' });

    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
    let current = makeFiber(tree);
    hook.onCommitFiberRoot(1, { current }, undefined);
    current = commit(current, new Set(['Child']), { Child: { a: 2 } });
    hook.onCommitFiberRoot(1, { current }, undefined);

    const renders = ws.sent
      .filter((m) => m.type === 'render')
      .map((m) => (m.payload as { componentName: string }).componentName);
    expect(renders).toEqual(['App', 'Child', 'Child']);
    // 'ready' only once (1.2.0 sent it again when "start" re-hooked React)
    expect(ws.sent.filter((m) => m.type === 'ready')).toHaveLength(1);
  });

  it('reports the React version once React has loaded (1.3.0 always said "unknown")', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive({ type: 'start' });
    const ready = (): string[] =>
      ws.sent.filter((m) => m.type === 'ready').map((m) => m.payload.reactVersion);
    expect(ready()).toEqual(['unknown']);

    // React loads after the injected script and registers its renderer
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
    hook.inject({ version: '18.3.1' });
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(ready()).toEqual(['unknown', '18.3.1']);
  });

  it('applies the render thresholds sent by the CLI to the overlay colours', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive({ type: 'config', payload: { thresholds: { warning: 3, critical: 6 } } });
    const overlay = (injector as unknown as { overlay: { getSeverity: (r: unknown) => string } })
      .overlay;
    const at = (renderCount: number): string =>
      overlay.getSeverity({
        componentName: 'X',
        renderCount,
        renderTime: 0,
        phase: 'update',
        necessary: true,
        timestamp: 0,
      });
    expect([at(2), at(3), at(6)]).toEqual(['healthy', 'warning', 'critical']);
  });

  it('pauses on "stop" and resumes on "start"', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
    ws.receive({ type: 'stop' });
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(ws.sent.some((m) => m.type === 'render')).toBe(false);
    ws.receive({ type: 'start' });
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(ws.sent.some((m) => m.type === 'render')).toBe(true);
  });

  it('wraps an existing DevTools hook and restores it on destroy()', () => {
    const win = freshWindow();
    const original = vi.fn();
    win.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      renderers: new Map(),
      supportsFiber: true,
      inject: () => 1,
      onCommitFiberRoot: original,
      onCommitFiberUnmount: () => {},
    };
    injector = installReactCheck(win);
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    expect(hook.onCommitFiberRoot).not.toBe(original);
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(original).toHaveBeenCalledTimes(1);

    injector!.destroy();
    expect(hook.onCommitFiberRoot).toBe(original);
  });

  it('destroy() stops reconnecting, removes the overlay and ignores later commits', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    expect(document.getElementById('reactcheck-overlay-host')).not.toBeNull();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;

    injector!.destroy();
    expect(document.getElementById('reactcheck-overlay-host')).toBeNull();
    // closing the socket during destroy must not schedule a reconnect
    vi.advanceTimersByTime(10_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);

    const sentBefore = ws.sent.length;
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(ws.sent.length).toBe(sentBefore);
  });

  it('reconnects after the CLI disconnects and bounds the offline queue', () => {
    const win = freshWindow();
    injector = installReactCheck(win);
    const ws = FakeWebSocket.instances[0]!;
    ws.close(); // CLI not running
    vi.advanceTimersByTime(2000);
    expect(FakeWebSocket.instances).toHaveLength(2);

    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
    const big = makeFiber({
      name: 'Root',
      tag: FiberTag.HostRoot,
      children: Array.from({ length: 6000 }, () => ({ name: 'Row' })),
    });
    hook.onCommitFiberRoot(1, { current: big }, undefined);

    const ws2 = FakeWebSocket.instances[1]!;
    ws2.open();
    // ready + at most 5000 queued messages
    expect(ws2.sent.length).toBeLessThanOrEqual(5001);
  });

  it('reports measured FPS over the socket', () => {
    const win = freshWindow();
    let rafCallback: (() => void) | null = null;
    const raf = vi.fn((cb: () => void) => {
      rafCallback = cb;
      return 1;
    });
    (win as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = raf;
    injector = installReactCheck(win);
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(40);
      const cb = rafCallback as (() => void) | null;
      cb?.();
    }
    const fps = ws.sent.filter((m) => m.type === 'fps');
    expect(fps.length).toBeGreaterThan(0);
    expect(fps[0]!.payload).toBeGreaterThan(15);
    expect(fps[0]!.payload).toBeLessThan(40);
  });
});
