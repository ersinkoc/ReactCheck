/**
 * ProxyServer: serves the real browser script and injects it into proxied HTML
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ProxyServer, injectScriptTag, SCANNER_SCRIPT_PATH } from '../../../src/server/proxy.js';

function listen(server: Server): Promise<number> {
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port))
  );
}

/** Raw HTTP GET so that invalid framing is visible (fetch would just throw) */
function get(
  port: number,
  path: string
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => {
        body += c;
      });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('injectScriptTag', () => {
  const tag = `<script src="${SCANNER_SCRIPT_PATH}"></script>`;

  it('inserts at the start of <head> so it runs before the app scripts', () => {
    expect(
      injectScriptTag('<html><head lang="x"><script src="/app.js"></script></head></html>')
    ).toBe(`<html><head lang="x">${tag}<script src="/app.js"></script></head></html>`);
  });

  it('does not confuse <header> with <head>', () => {
    expect(injectScriptTag('<html><body><header>x</header></body></html>')).toBe(
      `<html>${tag}<body><header>x</header></body></html>`
    );
  });

  it('handles documents without html/head and keeps the doctype first', () => {
    expect(injectScriptTag('<!DOCTYPE html><p>hi</p>')).toBe(`<!DOCTYPE html>${tag}<p>hi</p>`);
    expect(injectScriptTag('<p>hi</p>')).toBe(`${tag}<p>hi</p>`);
  });

  it('is idempotent', () => {
    const once = injectScriptTag('<head></head>');
    expect(injectScriptTag(once)).toBe(once);
  });
});

describe('ProxyServer', () => {
  let upstream: Server | null = null;
  let proxy: ProxyServer | null = null;

  afterEach(async () => {
    await proxy?.stop();
    proxy = null;
    await new Promise<void>((resolve) => (upstream ? upstream.close(() => resolve()) : resolve()));
    upstream = null;
  });

  it('serves the injection script and injects it into chunked HTML responses with valid framing', async () => {
    upstream = createServer((req, res) => {
      if (req.url === '/') {
        // No content-length: Node sends Transfer-Encoding: chunked
        res.writeHead(200, { 'content-type': 'text/html' });
        res.write('<!doctype html><html><head><title>t</title></head>');
        res.end('<body><div id="root"></div></body></html>');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end('console.log(1)');
    });
    const upstreamPort = await listen(upstream);

    proxy = new ProxyServer({
      target: `http://127.0.0.1:${upstreamPort}`,
      port: 0,
      wsPort: 3099,
      injectionScript: 'window.__INJECTED__ = true;',
    });
    await proxy.start();
    const port = Number(new URL(proxy.getProxyUrl()).port);
    expect(port).toBeGreaterThan(0);

    const page = await get(port, '/');
    expect(page.status).toBe(200);
    expect(page.headers['transfer-encoding']).toBeUndefined();
    expect(Number(page.headers['content-length'])).toBe(Buffer.byteLength(page.body));
    expect(page.body).toContain(`<head><script src="${SCANNER_SCRIPT_PATH}"></script><title>`);

    const script = await get(port, SCANNER_SCRIPT_PATH);
    expect(script.status).toBe(200);
    expect(script.body).toBe('window.__INJECTED__ = true;');

    const asset = await get(port, '/app.js');
    expect(asset.body).toBe('console.log(1)');
  });

  it('loads the bundled browser script when none is given (regression: served a stub comment)', async () => {
    upstream = createServer((_req, res) => {
      res.end('ok');
    });
    const upstreamPort = await listen(upstream);
    proxy = new ProxyServer({ target: `http://127.0.0.1:${upstreamPort}`, port: 0, wsPort: 4567 });
    await proxy.start();
    const port = Number(new URL(proxy.getProxyUrl()).port);
    const script = await get(port, SCANNER_SCRIPT_PATH);
    expect(script.body.startsWith('window.__REACTCHECK_PORT__ = 4567;')).toBe(true);
    expect(script.body.length).toBeGreaterThan(10_000);
  });
});
