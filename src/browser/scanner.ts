/**
 * Browser-side scanner for React render tracking
 * @packageDocumentation
 */

import type {
  RenderInfo,
  FiberNode,
  ReactDevToolsHook,
  WindowWithReactDevTools,
  ScannerConfig,
} from '../types.js';
import { EventEmitter } from '../utils/event-emitter.js';
import {
  getComponentName,
  isUserComponent,
  createRenderInfo,
  didFiberRender,
  FiberTag,
} from '../core/fiber.js';
import { Overlay } from './overlay.js';
import { matchComponentPattern } from '../utils/pattern.js';

/**
 * Render event with DOM element reference
 */
export interface RenderEvent {
  /** Render information */
  render: RenderInfo;
  /** DOM element associated with this render (if found) */
  element: Element | null;
}

/**
 * Browser scanner events
 */
export interface BrowserScannerEvents {
  /** Index signature for EventMap compatibility */
  [key: string]: unknown;
  /** Emitted on each render with DOM element */
  render: RenderEvent;
  /** Emitted when scanner is ready */
  ready: { reactVersion: string };
  /** Emitted on error */
  error: Error;
}

/**
 * Default scanner configuration
 */
const DEFAULT_CONFIG: ScannerConfig = {
  trackUnnecessary: true,
  fpsThreshold: 30,
  highlightRenders: true,
  animationSpeed: 'fast',
};

/**
 * Browser-side scanner that hooks into React to track renders
 */
export class BrowserScanner extends EventEmitter<BrowserScannerEvents> {
  /** Scanner configuration */
  private config: ScannerConfig;

  /** Whether scanner is running */
  private running: boolean = false;

  /** React version detected */
  private reactVersion: string = 'unknown';

  /** Component render counts */
  private renderCounts: Map<string, number> = new Map();

  /** Original DevTools hook methods */
  private originalOnCommitFiberRoot: ReactDevToolsHook['onCommitFiberRoot'] | null = null;

  /** Hook installed by this scanner (kept across stop()/start(); React holds a reference to it) */
  private installedHook: ReactDevToolsHook | null = null;

  /** Window reference */
  private win: WindowWithReactDevTools;

  /** Overlay for visual feedback */
  private overlay: Overlay | null = null;

  /**
   * Create a new browser scanner
   * @param config - Scanner configuration
   * @param win - Window object (for testing)
   */
  constructor(config: Partial<ScannerConfig> = {}, win?: WindowWithReactDevTools) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.win = win ?? (typeof window !== 'undefined' ? window : ({} as WindowWithReactDevTools));
  }

  /**
   * Get DOM element from fiber node
   * React stores the DOM node in fiber.stateNode for host components
   * or we need to walk down to find the first DOM node
   * @param fiber - Fiber node
   * @returns DOM Element or null
   */
  private getDOMElement(fiber: FiberNode): Element | null {
    if (typeof Element === 'undefined') {
      return null;
    }

    // First try stateNode directly
    if (fiber.stateNode instanceof Element) {
      return fiber.stateNode;
    }

    // Walk down to find the first DOM node (for function/class components)
    let current: FiberNode | null = fiber.child;
    while (current) {
      if (current.stateNode instanceof Element) {
        return current.stateNode;
      }
      // Try next child or sibling
      if (current.child) {
        current = current.child;
      } else if (current.sibling) {
        current = current.sibling;
      } else {
        // Go back up and try siblings
        let parent = current.return;
        while (parent && parent !== fiber && !parent.sibling) {
          parent = parent.return;
        }
        current = parent && parent !== fiber ? parent.sibling : null;
      }
    }

    return null;
  }

  /**
   * Enable visual overlay for render highlighting
   */
  enableOverlay(): void {
    if (this.overlay) return;

    this.overlay = new Overlay({
      enabled: true,
      highlightRenders: this.config.highlightRenders ?? true,
      showToolbar: true,
    });

    this.overlay.init();
  }

  /**
   * Disable visual overlay
   */
  disableOverlay(): void {
    if (this.overlay) {
      this.overlay.destroy();
      this.overlay = null;
    }
  }

  /**
   * Get overlay instance
   * @returns Overlay instance or null
   */
  getOverlay(): Overlay | null {
    return this.overlay;
  }

  /**
   * Start the scanner
   */
  start(): void {
    if (this.running) return;

    try {
      this.hookIntoReact();
      this.running = true;
    } catch (error) {
      this.emit('error', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Stop the scanner
   */
  stop(): void {
    if (!this.running) return;

    this.unhookFromReact();
    this.disableOverlay();
    this.running = false;
  }

  /**
   * Reset the scanner state
   */
  reset(): void {
    this.renderCounts.clear();
  }

  /**
   * Hook into React DevTools global hook
   */
  private hookIntoReact(): void {
    const hook = this.win.__REACT_DEVTOOLS_GLOBAL_HOOK__;

    if (!hook) {
      // No DevTools hook, need to install our own
      this.installHook();
      return;
    }

    // Restart after stop(): our own hook still forwards commits while running,
    // wrapping it again would report every render twice
    if (hook === this.installedHook) {
      this.emit('ready', { reactVersion: this.getReactVersion() });
      return;
    }

    // Store original method
    const original = hook.onCommitFiberRoot;
    this.originalOnCommitFiberRoot = original;

    // Override commit method
    hook.onCommitFiberRoot = (rendererID, root, priorityLevel) => {
      // Call original first
      original.call(hook, rendererID, root, priorityLevel);

      // Process the commit (ignored after stop())
      if (this.running) {
        this.processCommit(root.current);
      }
    };

    // Detect React version
    this.reactVersion = this.detectReactVersion(hook);

    this.emit('ready', { reactVersion: this.reactVersion });
  }

  /**
   * Install our own hook if DevTools hook is not present
   */
  private installHook(): void {
    const hook: ReactDevToolsHook = {
      renderers: new Map(),
      supportsFiber: true,
      inject: (renderer) => {
        const id = hook.renderers.size + 1;
        hook.renderers.set(id, renderer);
        return id;
      },
      onCommitFiberRoot: (_rendererID, root, _priorityLevel) => {
        // React keeps a reference to this hook, so stop() cannot remove it;
        // ignore commits while the scanner is stopped instead.
        if (this.running) {
          this.processCommit(root.current);
        }
      },
      onCommitFiberUnmount: () => {},
    };

    this.win.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;
    this.installedHook = hook;
    this.emit('ready', { reactVersion: 'unknown (hook installed)' });
  }

  /**
   * Unhook from React
   */
  private unhookFromReact(): void {
    const hook = this.win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (hook && this.originalOnCommitFiberRoot) {
      hook.onCommitFiberRoot = this.originalOnCommitFiberRoot;
      this.originalOnCommitFiberRoot = null;
    }
  }

  /**
   * Detect React version from hook
   * @param hook - DevTools hook
   * @returns React version string
   */
  private detectReactVersion(hook: ReactDevToolsHook): string {
    if (hook.renderers.size === 0) {
      return 'unknown';
    }

    const renderer = hook.renderers.values().next().value;
    if (renderer && typeof renderer === 'object' && 'version' in renderer) {
      return String(renderer.version);
    }

    return 'unknown';
  }

  /**
   * Process a fiber commit (public for IIFE hook integration).
   *
   * Only components that actually rendered in this commit are reported: React
   * reuses untouched subtrees (their `child` pointer is shared with the
   * alternate) and bailed-out components do not get the `PerformedWork` flag.
   * @param rootFiber - Root fiber of the committed tree (`root.current`)
   */
  processCommit(rootFiber: FiberNode): void {
    // Iterative traversal so that very wide/deep trees cannot overflow the stack
    const stack: Array<{ fiber: FiberNode; parent: string | null }> = [
      { fiber: rootFiber, parent: null },
    ];

    while (stack.length > 0) {
      const item = stack.pop();
      if (!item) continue;
      const { fiber } = item;
      let parent = item.parent;

      if (fiber.sibling) {
        stack.push({ fiber: fiber.sibling, parent: item.parent });
      }

      if (isUserComponent(fiber)) {
        // MemoComponent wrappers render through their inner component fiber;
        // counting both would report every memo render twice.
        if (fiber.tag !== FiberTag.MemoComponent && didFiberRender(fiber)) {
          this.processFiber(fiber, parent);
        }
        parent = getComponentName(fiber);
      }

      // Skip subtrees React did not touch in this commit
      const alternate = fiber.alternate;
      if (alternate && fiber !== rootFiber && fiber.child === alternate.child) {
        continue;
      }

      if (fiber.child) {
        stack.push({ fiber: fiber.child, parent });
      }
    }
  }

  /**
   * Process a single fiber
   * @param fiber - Fiber to process
   * @param parent - Parent component name
   */
  private processFiber(fiber: FiberNode, parent: string | null): void {
    const componentName = getComponentName(fiber);

    // Skip filtered components
    if (this.shouldFilterComponent(componentName)) {
      return;
    }

    // Compare against the previous committed version of this fiber
    const alternate = fiber.alternate ?? null;
    const phase: 'mount' | 'update' = alternate ? 'update' : 'mount';

    // Create render info
    const renderInfo = createRenderInfo(
      fiber,
      phase,
      alternate ? (alternate.memoizedProps ?? {}) : null,
      alternate ? alternate.memoizedState : undefined
    );

    // Update render count
    const currentCount = this.renderCounts.get(componentName) ?? 0;
    const newCount = currentCount + 1;
    this.renderCounts.set(componentName, newCount);
    renderInfo.renderCount = newCount;
    if (parent) {
      renderInfo.parent = parent;
    }

    // Get DOM element for this fiber
    const domElement = this.getDOMElement(fiber);

    // Visual highlight if overlay is enabled
    if (this.overlay && this.config.highlightRenders) {
      if (domElement) {
        this.overlay.highlight(renderInfo, domElement);
      } else {
        // Still record render even without DOM element
        this.overlay.recordRender(renderInfo);
      }
    }

    // Emit render event with DOM element
    this.emit('render', { render: renderInfo, element: domElement });
  }

  /**
   * Check if component should be filtered out
   * @param name - Component name
   * @returns true if should be filtered
   */
  private shouldFilterComponent(name: string): boolean {
    // Filter React internal components
    if (name.startsWith('__')) return true;
    if (name === 'Fragment') return true;
    if (name === 'Suspense') return true;
    if (name === 'Profiler') return true;

    // Check include/exclude patterns
    const { include, exclude } = this.config;

    if (include && include.length > 0) {
      const included = include.some((pattern) => this.matchPattern(name, pattern));
      if (!included) return true;
    }

    if (exclude && exclude.length > 0) {
      const excluded = exclude.some((pattern) => this.matchPattern(name, pattern));
      if (excluded) return true;
    }

    return false;
  }

  /**
   * Simple glob pattern matching
   * @param name - Component name
   * @param pattern - Glob pattern
   * @returns true if matches
   */
  private matchPattern(name: string, pattern: string): boolean {
    return matchComponentPattern(name, pattern);
  }

  /**
   * Get current configuration
   * @returns Scanner configuration
   */
  getConfig(): ScannerConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   * @param config - Partial configuration
   */
  configure(config: Partial<ScannerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Check if scanner is running
   * @returns true if running
   */
  isRunning(): boolean {
    return this.running;
  }

  /**
   * Get detected React version
   * @returns React version string
   */
  getReactVersion(): string {
    // The hook is usually installed before React loads; detect the version
    // lazily once a renderer has been injected
    if (this.reactVersion.startsWith('unknown')) {
      const hook = this.win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
      if (hook?.renderers instanceof Map) {
        const version = this.detectReactVersion(hook);
        if (version !== 'unknown') {
          this.reactVersion = version;
        }
      }
    }
    return this.reactVersion;
  }

  /**
   * Get render count for a component
   * @param name - Component name
   * @returns Render count
   */
  getRenderCount(name: string): number {
    return this.renderCounts.get(name) ?? 0;
  }

  /**
   * Get all render counts
   * @returns Map of component names to render counts
   */
  getAllRenderCounts(): Map<string, number> {
    return new Map(this.renderCounts);
  }
}
