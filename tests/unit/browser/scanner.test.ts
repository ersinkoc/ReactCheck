// @vitest-environment happy-dom
/**
 * BrowserScanner render detection. Regression tests for 1.2.0, which walked the
 * whole fiber tree on every commit (so every mounted component was reported on
 * every commit) and compared against stale WeakMap state.
 */
import { describe, it, expect, vi } from 'vitest';
import { BrowserScanner, type RenderEvent } from '../../../src/browser/scanner.js';
import { FiberTag } from '../../../src/core/fiber.js';
import type { WindowWithReactDevTools } from '../../../src/types.js';
import { commit, find, makeFiber, type Spec } from './fiber-helpers.js';

const tree: Spec = {
  name: 'Root',
  tag: FiberTag.HostRoot,
  children: [
    {
      name: 'App',
      children: [
        {
          name: 'Ticker',
          props: {},
          children: [
            { name: 'Leaf', props: { v: 0 } },
            { name: 'Static', props: {} },
            { name: 'MemoChild', tag: FiberTag.SimpleMemoComponent, props: {} },
          ],
        },
        { name: 'Idle', props: {} },
      ],
    },
  ],
};

function collect(scanner: BrowserScanner): RenderEvent[] {
  const events: RenderEvent[] = [];
  scanner.on('render', (e) => events.push(e));
  return events;
}

function counts(events: RenderEvent[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) out[e.render.componentName] = (out[e.render.componentName] ?? 0) + 1;
  return out;
}

describe('BrowserScanner.processCommit', () => {
  it('reports every component once on mount', () => {
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    const events = collect(scanner);
    scanner.processCommit(makeFiber(tree));
    expect(counts(events)).toEqual({
      App: 1,
      Ticker: 1,
      Leaf: 1,
      Static: 1,
      MemoChild: 1,
      Idle: 1,
    });
    expect(events.every((e) => e.render.phase === 'mount')).toBe(true);
  });

  it('reports only components that rendered in an update commit', () => {
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    let current = makeFiber(tree);
    scanner.processCommit(current);
    const events = collect(scanner);

    // Ticker state update: Ticker, Leaf, Static re-render; MemoChild bails out; App/Idle untouched
    for (let i = 1; i <= 3; i++) {
      current = commit(current, new Set(['Ticker', 'Leaf', 'Static']), { Leaf: { v: i } });
      scanner.processCommit(current);
    }

    expect(counts(events)).toEqual({ Ticker: 3, Leaf: 3, Static: 3 });
  });

  it('marks renders with unchanged props as unnecessary using the alternate fiber', () => {
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    let current = makeFiber(tree);
    scanner.processCommit(current);
    const events = collect(scanner);

    current = commit(current, new Set(['Ticker', 'Leaf', 'Static']), { Leaf: { v: 1 } });
    // Ticker's own state changed
    find(current, 'Ticker').memoizedState = { n: 1 };
    scanner.processCommit(current);

    const byName = Object.fromEntries(events.map((e) => [e.render.componentName, e.render]));
    expect(byName['Leaf']?.necessary).toBe(true);
    expect(byName['Leaf']?.changedProps).toEqual(['v']);
    expect(byName['Static']?.necessary).toBe(false);
    expect(byName['Ticker']?.necessary).toBe(true);
    expect(byName['Leaf']?.phase).toBe('update');
  });

  it('does not report a stale PerformedWork flag inside a reused subtree', () => {
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    let current = makeFiber(tree);
    scanner.processCommit(current);
    // Idle renders once on its own; its flag stays set afterwards
    current = commit(current, new Set(['Idle']));
    scanner.processCommit(current);
    expect(find(current, 'Idle').flags).toBe(1);

    const events = collect(scanner);
    current = commit(current, new Set(['Leaf']), { Leaf: { v: 5 } });
    scanner.processCommit(current);
    expect(counts(events)).toEqual({ Leaf: 1 });
  });

  it('counts React.memo (MemoComponent) wrappers once, through the inner component', () => {
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    const events = collect(scanner);
    scanner.processCommit(
      makeFiber({
        name: 'Root',
        tag: FiberTag.HostRoot,
        children: [{ name: 'Wrapper', tag: FiberTag.MemoComponent, children: [{ name: 'Inner' }] }],
      })
    );
    expect(events.map((e) => e.render.componentName)).toEqual(['Inner']);
  });

  it('handles very wide trees without recursion (no stack overflow)', () => {
    const children: Spec[] = Array.from({ length: 100_000 }, (_, i) => ({ name: `Row${i % 10}` }));
    const root = makeFiber({
      name: 'Root',
      tag: FiberTag.HostRoot,
      children: [{ name: 'List', children }],
    });
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    let total = 0;
    scanner.on('render', () => {
      total++;
    });
    expect(() => scanner.processCommit(root)).not.toThrow();
    expect(total).toBe(100_001);
  });

  it('respects include/exclude patterns without regex injection', () => {
    const scanner = new BrowserScanner(
      { exclude: ['Lea*', 'Bad(name'] },
      {} as WindowWithReactDevTools
    );
    const events = collect(scanner);
    scanner.processCommit(makeFiber(tree));
    expect(Object.keys(counts(events))).not.toContain('Leaf');
    expect(Object.keys(counts(events))).toContain('Static');
  });
});

describe('BrowserScanner hook lifecycle', () => {
  it('installs its own hook, ignores commits after stop()', () => {
    const win = {} as WindowWithReactDevTools;
    const scanner = new BrowserScanner({}, win);
    const handler = vi.fn();
    scanner.on('render', handler);
    scanner.start();
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
    expect(hook).toBeDefined();

    const root = makeFiber(tree);
    hook.onCommitFiberRoot(1, { current: root }, undefined);
    expect(handler).toHaveBeenCalledTimes(6);

    scanner.stop();
    handler.mockClear();
    hook.onCommitFiberRoot(1, { current: commit(root, new Set(['Leaf'])) }, undefined);
    expect(handler).not.toHaveBeenCalled();
  });

  it('wraps an existing hook and restores the exact original on stop()', () => {
    const original = vi.fn();
    const hook = {
      renderers: new Map<number, unknown>([[1, { version: '18.3.1' }]]),
      supportsFiber: true,
      inject: () => 1,
      onCommitFiberRoot: original,
      onCommitFiberUnmount: () => {},
    };
    const win = { __REACT_DEVTOOLS_GLOBAL_HOOK__: hook } as unknown as WindowWithReactDevTools;
    const scanner = new BrowserScanner({}, win);
    const handler = vi.fn();
    scanner.on('render', handler);
    scanner.start();
    expect(scanner.getReactVersion()).toBe('18.3.1');

    const root = { current: makeFiber(tree) };
    hook.onCommitFiberRoot(1, root, undefined);
    expect(original).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(6);

    scanner.stop();
    expect(hook.onCommitFiberRoot).toBe(original);
  });

  it('reports each render once after stop() and start() with its own hook', () => {
    const win = {} as WindowWithReactDevTools;
    const scanner = new BrowserScanner({}, win);
    const handler = vi.fn();
    scanner.on('render', handler);
    scanner.start();
    const hook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
    scanner.stop();
    scanner.start();
    scanner.stop();
    scanner.start();
    expect(win.__REACT_DEVTOOLS_GLOBAL_HOOK__).toBe(hook);

    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(handler).toHaveBeenCalledTimes(6);

    scanner.stop();
    handler.mockClear();
    hook.onCommitFiberRoot(1, { current: makeFiber(tree) }, undefined);
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not crash when DOM Element is unavailable', () => {
    const g = globalThis as { Element?: unknown };
    const saved = g.Element;
    delete g.Element;
    try {
      const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
      const events = collect(scanner);
      scanner.processCommit(makeFiber(tree));
      expect(events[0]?.element).toBeNull();
    } finally {
      g.Element = saved;
    }
  });
});

describe('1.3.1 regressions', () => {
  it('puts the parent component name into each render (render chains need it)', () => {
    const scanner = new BrowserScanner({}, {} as WindowWithReactDevTools);
    let current = makeFiber(tree);
    scanner.processCommit(current);
    const events = collect(scanner);
    current = commit(current, new Set(['Ticker', 'Leaf', 'Static']), { Leaf: { v: 1 } });
    scanner.processCommit(current);

    const parents = Object.fromEntries(
      events.map((e) => [e.render.componentName, e.render.parent])
    );
    expect(parents).toEqual({ Ticker: 'App', Leaf: 'Ticker', Static: 'Ticker' });
  });

  it('feeds a non-empty render chain to the core Scanner from browser render payloads', async () => {
    const { Scanner } = await import('../../../src/core/scanner.js');
    const core = new Scanner();
    const chains: string[][] = [];
    core.on('chain', (c) => chains.push(c.chain));
    core.start();
    const browser = new BrowserScanner({}, {} as WindowWithReactDevTools);
    // The CLI forwards the JSON payload only: scanner.addRender(message.payload)
    browser.on('render', ({ render }) =>
      core.addRender(JSON.parse(JSON.stringify(render)) as typeof render)
    );
    let current = makeFiber(tree);
    browser.processCommit(current);
    current = commit(current, new Set(['Ticker', 'Leaf', 'Static']), { Leaf: { v: 1 } });
    browser.processCommit(current);
    core.stop();

    expect(chains.length).toBeGreaterThan(0);
    expect(chains.some((c) => c.includes('Ticker') && c.includes('Leaf'))).toBe(true);
    expect((core.getStats('Leaf') as { parent?: string } | undefined)?.parent).toBe('Ticker');
  });

  it('detects the React version once React injects its renderer after the hook was installed', () => {
    const win = {} as WindowWithReactDevTools;
    const scanner = new BrowserScanner({}, win);
    scanner.start();
    expect(scanner.getReactVersion()).toMatch(/^unknown/);
    // React loads later and registers its renderer with the hook
    win.__REACT_DEVTOOLS_GLOBAL_HOOK__!.inject({ version: '18.3.1' });
    expect(scanner.getReactVersion()).toBe('18.3.1');
    scanner.stop();
  });
});
