/**
 * Server module exports
 * @packageDocumentation
 */

export {
  WebSocketServer,
  WebSocketClient,
  handleBrowserMessages,
  type WebSocketServerEvents,
} from './websocket.js';

export {
  ProxyServer,
  type ProxyServerEvents,
  type ProxyOptions,
} from './proxy.js';

export {
  BrowserLauncher,
  isPuppeteerAvailable,
  type BrowserLaunchOptions,
  type BrowserEvents,
  type PuppeteerPageLike,
  type PuppeteerBrowserLike,
} from './browser.js';

export {
  loadInjectionScript,
  INJECTION_SCRIPT_FILE,
} from './inject-script.js';
