/**
 * Regression: stop() called while start() was still pending.
 * - ProxyServer.start() that was loading the injection script started
 *   listening after stop() had resolved, leaving the port open.
 * - ProxyServer/WebSocketServer.start() never settled when stop() closed the
 *   server before it was listening.
 */
import { describe, it, expect, vi } from 'vitest';

const scriptGate: { release: ((script: string) => void) | null } = { release: null };

vi.mock('../../../src/server/inject-script.js', () => ({
  loadInjectionScript: () =>
    new Promise<string>((resolve) => {
      scriptGate.release = resolve;
    }),
}));

const { ProxyServer } = await import('../../../src/server/proxy.js');
const { WebSocketServer } = await import('../../../src/server/websocket.js');

function isListening(server: object): boolean {
  return (server as unknown as { server: { listening: boolean } }).server.listening;
}

describe('stop() while start() is pending', () => {
  it('ProxyServer does not listen when stopped while loading the injection script', async () => {
    const proxy = new ProxyServer({ target: 'http://127.0.0.1:1', port: 0, wsPort: 1 });
    const starting = proxy.start();
    await Promise.resolve();
    await proxy.stop();
    scriptGate.release?.('/* script */');

    await expect(starting).rejects.toThrow('Proxy server was stopped while starting');
    expect(isListening(proxy)).toBe(false);
  });

  it('ProxyServer.start() rejects when stopped before listening', async () => {
    const proxy = new ProxyServer({
      target: 'http://127.0.0.1:1',
      port: 0,
      wsPort: 1,
      injectionScript: '/* script */',
    });
    const starting = proxy.start();
    await proxy.stop();

    await expect(starting).rejects.toThrow('Proxy server was stopped while starting');
    expect(isListening(proxy)).toBe(false);
  });

  it('WebSocketServer.start() rejects when stopped before listening', async () => {
    const ws = new WebSocketServer(0);
    const starting = ws.start();
    await ws.stop();

    await expect(starting).rejects.toThrow('WebSocket server was stopped while starting');
    expect(isListening(ws)).toBe(false);
  });

  it('start() then stop() still works and the servers can be started again', async () => {
    const proxy = new ProxyServer({
      target: 'http://127.0.0.1:1',
      port: 0,
      wsPort: 1,
      injectionScript: '/* script */',
    });
    const ws = new WebSocketServer(0);
    await proxy.start();
    await ws.start();
    expect([isListening(proxy), isListening(ws)]).toEqual([true, true]);
    await proxy.stop();
    await ws.stop();
    expect([isListening(proxy), isListening(ws)]).toEqual([false, false]);

    await proxy.start();
    expect(isListening(proxy)).toBe(true);
    await proxy.stop();
  });
});
