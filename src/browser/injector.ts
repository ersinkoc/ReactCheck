/**
 * Browser-side injector: coordinates the BrowserScanner, the Overlay and the
 * WebSocket connection to the CLI.
 *
 * This module has NO side effects when imported, so it is safe to import from
 * Node.js, SSR bundles and tests. The self-installing IIFE lives in
 * `inject.ts`, which is only built into `dist/browser-inject.global.js`.
 *
 * @packageDocumentation
 */

import type {
  BrowserMessage,
  CLIMessage,
  FiberNode,
  ScannerConfig,
  WindowWithReactDevTools,
} from '../types.js';
import { BrowserScanner } from './scanner.js';
import { Overlay } from './overlay.js';

/** Maximum number of messages buffered while the CLI is not connected */
const MAX_QUEUED_MESSAGES = 5000;

/** Maximum number of commits buffered before the injector is initialised */
const MAX_PENDING_COMMITS = 500;

/** Delay between reconnection attempts */
const RECONNECT_DELAY_MS = 2000;

/**
 * Main injector class that coordinates browser-side scanning
 */
export class ReactCheckInjector {
  /** Browser scanner instance */
  private scanner: BrowserScanner;

  /** Overlay instance */
  private overlay: Overlay;

  /** WebSocket connection to CLI */
  private ws: WebSocket | null = null;

  /** WebSocket port */
  private wsPort: number;

  /** Reconnect timeout handle */
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Whether initialized */
  private initialized: boolean = false;

  /** Whether destroyed (no more reconnects, commits are ignored) */
  private destroyed: boolean = false;

  /** Whether commit processing is paused (CLI sent `stop`) */
  private paused: boolean = false;

  /** Commits received before `init()` */
  private pendingCommits: FiberNode[] = [];

  /** Message queue for messages sent before connection */
  private messageQueue: BrowserMessage[] = [];

  /** requestAnimationFrame handle for FPS measurement */
  private rafHandle: number | null = null;

  /** Restores the React DevTools hook to its state before installation */
  private restoreHook: (() => void) | null = null;

  /** Window reference */
  private win: WindowWithReactDevTools;

  /** React version last reported to the CLI in a `ready` message */
  private reportedReactVersion: string = 'unknown';

  /**
   * Create the injector
   * @param win - Window object (defaults to the global window)
   */
  constructor(win?: WindowWithReactDevTools) {
    this.win = win ?? window;

    // Get WebSocket port from global
    this.wsPort = this.win.__REACTCHECK_PORT__ ?? 3099;

    // Create scanner and overlay
    this.scanner = new BrowserScanner(
      {
        trackUnnecessary: true,
        highlightRenders: true,
        animationSpeed: 'fast',
      },
      this.win
    );

    this.overlay = new Overlay({
      enabled: true,
      highlightRenders: true,
      showToolbar: true,
    });
  }

  /**
   * Feed a committed fiber root to the scanner. Called from the React DevTools
   * hook installed by {@link installReactCheck}.
   * @param root - Fiber root passed to `onCommitFiberRoot`
   */
  handleCommit(root: { current: FiberNode } | null | undefined): void {
    if (this.destroyed || this.paused || !root?.current) return;

    if (!this.initialized) {
      if (this.pendingCommits.length >= MAX_PENDING_COMMITS) {
        this.pendingCommits.shift();
      }
      this.pendingCommits.push(root.current);
      return;
    }

    this.scanner.processCommit(root.current);
  }

  /**
   * Initialize the injector
   */
  init(): void {
    if (this.initialized || this.destroyed) return;
    this.initialized = true;

    // Initialize overlay
    this.overlay.init();

    // Set up scanner events
    this.setupScannerEvents();

    // Connect to CLI
    this.connect();

    // Process commits that happened before the DOM was ready
    const pending = this.pendingCommits;
    this.pendingCommits = [];
    for (const fiber of pending) {
      this.scanner.processCommit(fiber);
    }

    // Measure real frame rate
    this.startFpsMeasurement();

    // eslint-disable-next-line no-console
    console.log('[ReactCheck] Initialized');
  }

  /**
   * Set up scanner event handlers
   */
  private setupScannerEvents(): void {
    this.scanner.on('render', ({ render, element }) => {
      // React usually loads after this script; report its version once known
      // (before the socket opens, onopen reports the version instead)
      if (
        this.reportedReactVersion.startsWith('unknown') &&
        this.ws?.readyState === WebSocket.OPEN
      ) {
        const version = this.scanner.getReactVersion();
        if (!version.startsWith('unknown')) {
          this.sendReady();
        }
      }

      // Send to CLI
      this.send({ type: 'render', payload: render });

      // Always record render for stats (even without DOM element)
      this.overlay.recordRender(render);

      // Highlight if we have a DOM element from fiber
      if (element) {
        this.overlay.highlight(render, element);
      }
    });

    this.scanner.on('ready', (info) => {
      this.send({ type: 'ready', payload: info });
    });

    this.scanner.on('error', (error) => {
      this.send({
        type: 'error',
        payload: { message: error.message, code: 'SCANNER_ERROR' },
      });
    });
  }

  /**
   * Measure frames per second with requestAnimationFrame and report it
   */
  private startFpsMeasurement(): void {
    const raf = (this.win as { requestAnimationFrame?: Window['requestAnimationFrame'] })
      .requestAnimationFrame;
    if (typeof raf !== 'function') return;

    let frames = 0;
    let windowStart = Date.now();

    const tick = (): void => {
      if (this.destroyed) return;
      frames++;
      const now = Date.now();
      const elapsed = now - windowStart;
      if (elapsed >= 1000) {
        const fps = Math.round((frames * 1000) / elapsed);
        frames = 0;
        windowStart = now;
        this.overlay.updateFps(fps);
        if (!this.paused) {
          this.send({ type: 'fps', payload: fps });
        }
      }
      this.rafHandle = raf.call(this.win, tick);
    };

    this.rafHandle = raf.call(this.win, tick);
  }

  /**
   * Connect to CLI WebSocket server
   */
  private connect(): void {
    if (this.destroyed) return;

    if (this.ws) {
      this.detachSocket(this.ws);
      this.ws.close();
      this.ws = null;
    }

    try {
      const ws = new WebSocket(`ws://localhost:${this.wsPort}`);
      this.ws = ws;

      ws.onopen = () => {
        // eslint-disable-next-line no-console
        console.log('[ReactCheck] Connected to CLI');

        // Clear reconnect timeout
        if (this.reconnectTimeout) {
          clearTimeout(this.reconnectTimeout);
          this.reconnectTimeout = null;
        }

        // Send ready message with React version
        this.sendReady();

        // Flush any queued messages (renders that happened before connection)
        this.flushMessageQueue();
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data as string) as CLIMessage;
          this.handleMessage(message);
        } catch (error) {
          console.warn('[ReactCheck] Invalid message:', error);
        }
      };

      ws.onerror = (error) => {
        console.warn('[ReactCheck] WebSocket error:', error);
      };

      ws.onclose = () => {
        // eslint-disable-next-line no-console
        console.log('[ReactCheck] Disconnected from CLI');
        this.scheduleReconnect();
      };
    } catch (error) {
      console.warn('[ReactCheck] Failed to connect:', error);
      this.scheduleReconnect();
    }
  }

  /**
   * Remove event handlers from a socket so that closing it does not trigger
   * reconnects
   * @param ws - Socket
   */
  private detachSocket(ws: WebSocket): void {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
  }

  /**
   * Schedule a reconnection attempt
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimeout || this.destroyed) return;

    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      if (this.destroyed) return;
      // eslint-disable-next-line no-console
      console.log('[ReactCheck] Attempting to reconnect...');
      this.connect();
    }, RECONNECT_DELAY_MS);
  }

  /**
   * Handle message from CLI
   * @param message - CLI message
   */
  private handleMessage(message: CLIMessage): void {
    switch (message.type) {
      case 'start':
        // Commits are already forwarded by the DevTools hook installed in
        // installReactCheck(); calling scanner.start() here would hook React a
        // second time and count every render twice.
        this.paused = false;
        this.overlay.show();
        break;

      case 'stop':
        this.paused = true;
        break;

      case 'reset':
        this.scanner.reset();
        this.overlay.clear();
        break;

      case 'config':
        this.handleConfig(message.payload);
        break;

      case 'highlight':
        // Toggle highlight for specific component
        break;

      case 'toggle-overlay':
        this.handleToggleOverlay(message.payload.enabled);
        break;
    }
  }

  /**
   * Toggle overlay visibility
   * @param enabled - Whether overlay should be visible
   */
  private handleToggleOverlay(enabled: boolean): void {
    if (enabled) {
      this.overlay.show();
      this.overlay.configure({ highlightRenders: true });
      // eslint-disable-next-line no-console
      console.log('[ReactCheck] Overlay enabled');
    } else {
      this.overlay.hide();
      this.overlay.configure({ highlightRenders: false });
      // eslint-disable-next-line no-console
      console.log('[ReactCheck] Overlay disabled');
    }
  }

  /**
   * Get overlay visibility status
   * @returns Whether overlay is visible
   */
  isOverlayEnabled(): boolean {
    return this.overlay.isVisible();
  }

  /**
   * Toggle overlay (public method for console access)
   */
  toggleOverlay(): void {
    const enabled = !this.overlay.isVisible();
    this.handleToggleOverlay(enabled);
  }

  /**
   * Handle config update
   * @param config - New configuration
   */
  private handleConfig(config: Partial<ScannerConfig>): void {
    this.scanner.configure(config);

    if (config.highlightRenders !== undefined) {
      this.overlay.configure({ highlightRenders: config.highlightRenders });
    }

    const thresholds = config.thresholds;
    if (thresholds && Number.isFinite(thresholds.warning) && Number.isFinite(thresholds.critical)) {
      this.overlay.configure({
        thresholds: { warning: thresholds.warning, critical: thresholds.critical },
      });
    }
  }

  /**
   * Send a `ready` message with the React version detected so far
   */
  private sendReady(): void {
    this.reportedReactVersion = this.scanner.getReactVersion();
    this.send({
      type: 'ready',
      payload: { reactVersion: this.reportedReactVersion },
    });
  }

  /**
   * Send message to CLI
   * @param message - Browser message
   */
  private send(message: BrowserMessage): void {
    if (this.destroyed) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      // Queue message for later (bounded, oldest dropped first)
      if (this.messageQueue.length >= MAX_QUEUED_MESSAGES) {
        this.messageQueue.shift();
      }
      this.messageQueue.push(message);
    }
  }

  /**
   * Flush queued messages after connection
   */
  private flushMessageQueue(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.messageQueue.length > 0) {
      for (const message of this.messageQueue) {
        this.ws.send(JSON.stringify(message));
      }
      this.messageQueue = [];
    }
  }

  /**
   * Register a function that restores the DevTools hook on destroy
   * @param restore - Restore callback
   */
  setHookRestorer(restore: () => void): void {
    this.restoreHook = restore;
  }

  /**
   * Destroy the injector: stops reconnecting, closes the socket, restores the
   * React DevTools hook, removes the overlay and cancels all timers.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.rafHandle !== null) {
      const caf = (this.win as { cancelAnimationFrame?: Window['cancelAnimationFrame'] })
        .cancelAnimationFrame;
      if (typeof caf === 'function') {
        caf.call(this.win, this.rafHandle);
      }
      this.rafHandle = null;
    }

    if (this.ws) {
      this.detachSocket(this.ws);
      this.ws.close();
      this.ws = null;
    }

    if (this.restoreHook) {
      this.restoreHook();
      this.restoreHook = null;
    }

    this.pendingCommits = [];
    this.messageQueue = [];
    this.scanner.stop();
    this.scanner.removeAllListeners();
    this.overlay.destroy();
    this.initialized = false;
  }
}

/**
 * Install ReactCheck into a page: hooks the React DevTools global hook (creating
 * it when React has not loaded yet), creates the injector and initialises it
 * once the DOM is ready. Returns `null` on internal pages or when ReactCheck is
 * already installed.
 *
 * @param win - Window object
 * @returns The injector instance, or null when nothing was installed
 */
export function installReactCheck(win: WindowWithReactDevTools): ReactCheckInjector | null {
  const currentUrl = win.location.href;
  if (
    currentUrl === 'about:blank' ||
    currentUrl.startsWith('chrome://') ||
    currentUrl.startsWith('chrome-extension://') ||
    currentUrl.startsWith('devtools://')
  ) {
    return null;
  }

  if (win.__REACTCHECK_INJECTED__) {
    return null;
  }
  win.__REACTCHECK_INJECTED__ = true;

  const injector = new ReactCheckInjector(win);

  const existingHook = win.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!existingHook) {
    // No existing hook - install our own before React loads
    const hook = {
      renderers: new Map<number, unknown>(),
      supportsFiber: true,
      inject(renderer: unknown): number {
        const id = hook.renderers.size + 1;
        hook.renderers.set(id, renderer);
        return id;
      },
      onCommitFiberRoot(_rendererID: number, root: { current: FiberNode }): void {
        injector.handleCommit(root);
      },
      onCommitFiberUnmount(): void {},
    };
    win.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;
    injector.setHookRestorer(() => {
      // React keeps a reference to the hook object, so neutralise it instead of deleting it
      hook.onCommitFiberRoot = (): void => {};
    });
    // eslint-disable-next-line no-console
    console.log('[ReactCheck] DevTools hook installed');
  } else {
    // Hook already exists (e.g. React DevTools extension, Vite refresh) - wrap it
    const originalOnCommit = existingHook.onCommitFiberRoot;
    existingHook.onCommitFiberRoot = (rendererID, root, priorityLevel): void => {
      originalOnCommit.call(existingHook, rendererID, root, priorityLevel);
      injector.handleCommit(root);
    };
    injector.setHookRestorer(() => {
      existingHook.onCommitFiberRoot = originalOnCommit;
    });
    // eslint-disable-next-line no-console
    console.log('[ReactCheck] Wrapped existing DevTools hook');
  }

  // Initialize after DOM is ready (for overlay and WebSocket)
  const doc = win.document;
  if (doc.readyState === 'loading') {
    doc.addEventListener(
      'DOMContentLoaded',
      () => {
        injector.init();
      },
      { once: true }
    );
  } else {
    injector.init();
  }

  // Expose for debugging / console access
  (win as unknown as { __REACTCHECK__: ReactCheckInjector }).__REACTCHECK__ = injector;

  return injector;
}
