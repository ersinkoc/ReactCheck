/**
 * Scanner (Node side): filtering, FPS, rule configuration and timers
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Scanner } from '../../../src/core/scanner.js';
import { createScanner } from '../../../src/index.js';
import type { RenderInfo } from '../../../src/types.js';

const render = (componentName: string, overrides: Partial<RenderInfo> = {}): RenderInfo => ({
  componentName,
  renderCount: 1,
  renderTime: 1,
  phase: 'update',
  necessary: false,
  timestamp: Date.now(),
  ...overrides,
});

describe('Scanner', () => {
  let scanner: Scanner | null = null;
  afterEach(() => {
    scanner?.stop();
    scanner = null;
    vi.useRealTimers();
  });

  it('applies include/exclude glob patterns (regression: createScanner ignored them)', () => {
    scanner = createScanner({ include: ['App*', 'List?'], exclude: ['AppDebug*'] });
    scanner.start();
    for (const name of ['App', 'AppShell', 'AppDebugPanel', 'List1', 'List12', 'Other']) {
      scanner.addRender(render(name));
    }
    expect(
      scanner
        .getSnapshot()
        .map((c) => c.name)
        .sort()
    ).toEqual(['App', 'AppShell', 'List1']);
  });

  it('treats regex characters in patterns literally', () => {
    scanner = new Scanner({ config: { exclude: ['Memo(Foo)', '.*'] } });
    scanner.start();
    scanner.addRender(render('Memo(Foo)'));
    scanner.addRender(render('MemoXFooX'));
    expect(scanner.getSnapshot().map((c) => c.name)).toEqual(['MemoXFooX']);
  });

  it('does not report renders per second as FPS (regression: "Avg FPS: 232")', () => {
    vi.useFakeTimers();
    scanner = new Scanner();
    scanner.start();
    for (let i = 0; i < 500; i++) scanner.addRender(render('Busy'));
    vi.advanceTimersByTime(1100);
    expect(scanner.getSummary().avgFps).toBe(60); // no samples yet -> default
  });

  it('records FPS samples measured in the browser and emits fps-drop below the threshold', () => {
    scanner = new Scanner({ thresholds: { fps: 40 } });
    const drops: number[] = [];
    scanner.on('fps-drop', (fps) => drops.push(fps));
    scanner.start();
    scanner.recordFps(59.6);
    scanner.recordFps(22);
    scanner.recordFps(Number.NaN);
    scanner.recordFps(-1);
    expect(scanner.getFps()).toBe(22);
    expect(drops).toEqual([22]);
    expect(scanner.getSummary().minFps).toBe(22);
    expect(scanner.getSummary().avgFps).toBe(41);
  });

  it('derives FPS from recordFrame() calls', () => {
    vi.useFakeTimers();
    scanner = new Scanner();
    scanner.start();
    for (let i = 0; i < 30; i++) scanner.recordFrame();
    vi.advanceTimersByTime(1000);
    expect(scanner.getFps()).toBe(30);
  });

  it('does not keep the Node.js process alive with its timers', () => {
    scanner = new Scanner();
    scanner.start();
    scanner.addRender(render('A'));
    const internals = scanner as unknown as {
      fpsInterval: NodeJS.Timeout;
      batchTimeout: NodeJS.Timeout;
    };
    expect(internals.fpsInterval.hasRef()).toBe(false);
    expect(internals.batchTimeout.hasRef()).toBe(false);
  });

  it('passes rule levels to the fix suggester ("off" disables a rule)', () => {
    const noisy = (s: Scanner): string[] => {
      s.start();
      for (let i = 0; i < 80; i++) s.addRender(render('Hot', { renderTime: 20 }));
      return s.analyzeComponent('Hot').map((x) => x.fix);
    };
    const all = noisy(new Scanner());
    expect(all).toContain('React.memo');
    const filtered = noisy(
      new Scanner({
        rules: { 'unnecessary-rerenders-memo': 'off', 'expensive-computation-memo': ['off', {}] },
      })
    );
    expect(filtered).not.toContain('React.memo');
    expect(filtered.length).toBeLessThan(all.length);
  });
});

describe('Scanner suggestions (1.3.1)', () => {
  it('regenerates suggestions when the component keeps rendering (regression: text and severity went stale)', () => {
    const scanner = createScanner({ thresholds: { warning: 10, critical: 40 } });
    scanner.start();
    const add = (i: number): void =>
      scanner.addRender(
        render('Row', { renderCount: i, phase: i === 1 ? 'mount' : 'update', necessary: i === 1 }),
        'List'
      );
    for (let i = 1; i <= 12; i++) add(i);
    const early = scanner.getSuggestions().find((s) => s.fix === 'React.memo');
    expect(early?.severity).toBe('warning');

    for (let i = 13; i <= 100; i++) add(i);
    const memo = scanner.getSuggestions().find((s) => s.fix === 'React.memo');
    expect(memo?.severity).toBe('critical');
    expect(memo?.issue).toContain('out of 100 total renders');
    expect(
      scanner.getComponentSuggestions('Row').find((s) => s.fix === 'React.memo')?.issue
    ).toContain('99 times');
    expect(scanner.export().suggestions.find((s) => s.fix === 'React.memo')?.issue).toContain(
      'out of 100'
    );
    scanner.stop();
  });

  it('uses render.parent from browser payloads for chains and stats', () => {
    const scanner = createScanner();
    const chains: string[][] = [];
    scanner.on('chain', (c) => chains.push(c.chain));
    scanner.start();
    const now = Date.now();
    scanner.addRender(render('Parent', { timestamp: now, changedState: ['state'] }));
    scanner.addRender(render('Child', { timestamp: now, parent: 'Parent' }));
    scanner.stop();
    expect(chains).toEqual([['Parent', 'Child']]);
    expect(scanner.getSnapshot().find((c) => c.name === 'Child')?.parent).toBe('Parent');
  });
});
