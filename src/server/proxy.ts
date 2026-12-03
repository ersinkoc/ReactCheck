/**
 * HTTP proxy server for script injection
 * @packageDocumentation
 */

import {
  createServer,
  request as httpRequest,
  type Server,
  type IncomingMessage,
  type ServerResponse,
  type RequestOptions,
} from 'node:http';
import { request as httpsRequest } from 'node:https';
import { URL } from 'node:url';
import { EventEmitter } from '../utils/event-emitter.js';
import { Logger, LogLevel } from '../utils/logger.js';
import { loadInjectionScript } from './inject-script.js';

const logger = new Logger({ prefix: 'proxy', level: LogLevel.INFO });

/** Path under which the proxy serves the browser scanner script */
export const SCANNER_SCRIPT_PATH = '/__reactcheck__/scanner.js';

/**
 * Insert the ReactCheck `<script>` tag into an HTML document. The tag is placed
 * at the very beginning of `<head>` so that it runs before React loads and can
 * install the DevTools hook. It references the script by URL (not inline) so
 * that a `script-src 'self'` Content-Security-Policy still allows it.
 * @param html - HTML document
 * @returns HTML with the script tag inserted (unchanged if already present)
 */
export function injectScriptTag(html: string): string {
  const tag = `<script src="${SCANNER_SCRIPT_PATH}"></script>`;
  if (html.includes(tag)) return html;

  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + tag + html.slice(at);
  }

  const htmlTag = /<html(?:\s[^>]*)?>/i.exec(html);
  if (htmlTag) {
    const at = htmlTag.index + htmlTag[0].length;
    return html.slice(0, at) + tag + html.slice(at);
  }

  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) {
    return doctype[0] + tag + html.slice(doctype[0].length);
  }

  return tag + html;
}

/**
 * Proxy server events
 */
export interface ProxyServerEvents {
  /** Index signature for EventMap compatibility */
  [key: string]: unknown;
  /** Server started listening */
  listening: { port: number };
  /** Request received */
  request: { url: string; method: string };
  /** HTML page served with injection */
  inject: { url: string };
  /** Error occurred */
  error: Error;
  /** Server closed */
  close: void;
}

/**
 * Proxy server options
 */
export interface ProxyOptions {
  /** Target URL to proxy */
  target: string;
  /** Port to listen on */
  port: number;
  /** WebSocket port for injection script */
  wsPort: number;
  /** Injection script content (optional, will use built-in if not provided) */
  injectionScript?: string;
}

/**
 * HTTP proxy server that injects ReactCheck scanner into HTML pages
 */
export class ProxyServer extends EventEmitter<ProxyServerEvents> {
  /** HTTP server instance */
  private server: Server;

  /** Proxy options */
  private options: ProxyOptions;

  /** Target URL parsed */
  private targetUrl: URL;

  /** Injection script (loaded from the bundled browser script on start() when not provided) */
  private injectionScript: string | null;

  /** Bumped by stop(), so a start() still pending at that point is abandoned */
  private generation = 0;

  /**
   * Create a new proxy server
   * @param options - Proxy options
   */
  constructor(options: ProxyOptions) {
    super();
    this.options = options;
    this.targetUrl = new URL(options.target);

    this.injectionScript = options.injectionScript ?? null;

    // Create server
    this.server = createServer((req, res) => {
      this.handleRequest(req, res).catch((error) => {
        logger.error('Request handling error:', error);
        this.emit('error', error as Error);
        res.statusCode = 500;
        res.end('Internal Server Error');
      });
    });

    this.server.on('error', (error) => {
      this.emit('error', error);
    });
  }

  /**
   * Handle incoming request
   * @param req - Client request
   * @param res - Server response
   */
  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const requestUrl = req.url ?? '/';

    // Handle special ReactCheck routes
    if (requestUrl.startsWith('/__reactcheck__/')) {
      this.handleReactCheckRoute(requestUrl, res);
      return;
    }

    this.emit('request', { url: requestUrl, method: req.method ?? 'GET' });

    // Build target URL
    const targetUrl = new URL(requestUrl, this.targetUrl);

    // Proxy the request
    await this.proxyRequest(req, res, targetUrl);
  }

  /**
   * Handle ReactCheck special routes
   * @param url - Request URL
   * @param res - Server response
   */
  private handleReactCheckRoute(url: string, res: ServerResponse): void {
    if (url === SCANNER_SCRIPT_PATH || url.startsWith(`${SCANNER_SCRIPT_PATH}?`)) {
      // Serve the browser scanner script
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(this.injectionScript ?? '');
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  }

  /**
   * Proxy a request to the target
   * @param req - Client request
   * @param res - Server response
   * @param targetUrl - Target URL
   */
  private proxyRequest(req: IncomingMessage, res: ServerResponse, targetUrl: URL): Promise<void> {
    return new Promise((resolve, reject) => {
      const isHttps = targetUrl.protocol === 'https:';
      const requestFn = isHttps ? httpsRequest : httpRequest;

      // Build headers without accept-encoding (don't request compressed responses)
      const headers: Record<string, string | string[] | undefined> = { ...req.headers };
      delete headers['accept-encoding'];
      headers['host'] = targetUrl.host;

      // Build request options
      const options: RequestOptions = {
        hostname: targetUrl.hostname,
        port: targetUrl.port || (isHttps ? 443 : 80),
        path: targetUrl.pathname + targetUrl.search,
        method: req.method,
        headers,
      };

      const proxyReq = requestFn(options, (proxyRes) => {
        const contentType = proxyRes.headers['content-type'] ?? '';

        // Check if this is (uncompressed) HTML
        const contentEncoding = String(
          proxyRes.headers['content-encoding'] ?? 'identity'
        ).toLowerCase();
        if (
          contentType.includes('text/html') &&
          (contentEncoding === 'identity' || contentEncoding === '')
        ) {
          this.injectAndRespond(proxyRes, res, targetUrl.href);
          resolve();
          return;
        }

        // Pass through non-HTML responses
        res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
        proxyRes.pipe(res);
        proxyRes.on('end', resolve);
      });

      proxyReq.on('error', (error) => {
        logger.error('Proxy request error:', error);
        reject(error);
      });

      // Pipe request body
      req.pipe(proxyReq);
    });
  }

  /**
   * Inject script and respond with modified HTML
   * @param proxyRes - Proxy response
   * @param res - Client response
   * @param url - Request URL
   */
  private injectAndRespond(proxyRes: IncomingMessage, res: ServerResponse, url: string): void {
    const chunks: Buffer[] = [];

    proxyRes.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    proxyRes.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf-8');

      const injected = injectScriptTag(body);

      this.emit('inject', { url });

      // Build response headers
      const headers: Record<string, string | number> = {};
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        const lower = key.toLowerCase();
        // The body is re-sent in one piece with a new length; chunked framing must not be forwarded
        if (lower !== 'content-length' && lower !== 'transfer-encoding' && value !== undefined) {
          headers[key] = Array.isArray(value) ? value.join(', ') : value;
        }
      }
      headers['content-length'] = Buffer.byteLength(injected);

      res.writeHead(proxyRes.statusCode ?? 200, headers);
      res.end(injected);
    });

    proxyRes.on('error', (error) => {
      logger.error('Proxy response error:', error);
      res.writeHead(502);
      res.end('Bad Gateway');
    });
  }

  /**
   * Start the proxy server
   */
  async start(): Promise<void> {
    const generation = this.generation;
    if (this.injectionScript === null) {
      this.injectionScript = await loadInjectionScript(this.options.wsPort);
    }
    // stop() ran while the script was loading: do not start listening after it
    if (generation !== this.generation) {
      throw new Error('Proxy server was stopped while starting');
    }

    return new Promise((resolve, reject) => {
      // stop() before the server is listening cancels the listen: settle start()
      const onClose = (): void => {
        this.server.removeListener('error', onError);
        reject(new Error('Proxy server was stopped while starting'));
      };
      const onError = (error: Error): void => {
        this.server.removeListener('close', onClose);
        reject(error);
      };
      this.server.once('error', onError);
      this.server.once('close', onClose);
      this.server.listen(this.options.port, () => {
        this.server.removeListener('error', onError);
        this.server.removeListener('close', onClose);
        // Resolve the real port when listening on port 0 (ephemeral)
        const address = this.server.address();
        if (address && typeof address === 'object') {
          this.options.port = address.port;
        }
        this.emit('listening', { port: this.options.port });
        logger.info(`Proxy server listening on http://localhost:${this.options.port}`);
        logger.info(`Proxying to ${this.options.target}`);
        resolve();
      });
    });
  }

  /**
   * Stop the proxy server
   */
  stop(): Promise<void> {
    this.generation++;
    return new Promise((resolve) => {
      this.server.close(() => {
        this.emit('close', undefined);
        resolve();
      });
    });
  }

  /**
   * Get the proxy URL
   * @returns Local proxy URL
   */
  getProxyUrl(): string {
    return `http://localhost:${this.options.port}`;
  }

  /**
   * Update injection script
   * @param script - New injection script
   */
  setInjectionScript(script: string): void {
    this.injectionScript = script;
  }
}
