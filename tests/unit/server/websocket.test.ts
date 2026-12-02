/**
 * WebSocket server: ephemeral port, message validation and frame size limit
 */
import { describe, it, expect, afterEach } from 'vitest';
import { connect, type Socket } from 'node:net';
import { randomBytes } from 'node:crypto';
import {
  WebSocketServer,
  handleBrowserMessages,
  MAX_FRAME_PAYLOAD,
  type WebSocketClient,
} from '../../../src/server/websocket.js';
import type { BrowserMessage } from '../../../src/types.js';

function handshake(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(
        [
          'GET / HTTP/1.1',
          `Host: 127.0.0.1:${port}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`,
          'Sec-WebSocket-Version: 13',
          '',
          '',
        ].join('\r\n')
      );
    });
    socket.once('data', (d) =>
      d.toString().startsWith('HTTP/1.1 101') ? resolve(socket) : reject(new Error(d.toString()))
    );
    socket.on('error', reject);
  });
}

function textFrame(text: string): Buffer {
  const payload = Buffer.from(text);
  const mask = randomBytes(4);
  const masked = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]!));
  let header: Buffer;
  if (payload.length < 126) {
    header = Buffer.from([0x81, 0x80 | payload.length]);
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  }
  return Buffer.concat([header, mask, masked]);
}

describe('WebSocketServer', () => {
  let server: WebSocketServer | null = null;

  afterEach(async () => {
    await server?.stop();
    server = null;
  });

  it('reports the real port when started on port 0', async () => {
    server = new WebSocketServer(0);
    await server.start();
    expect(server.getPort()).toBeGreaterThan(0);
  });

  it('delivers valid messages and ignores invalid JSON or shapes', async () => {
    server = new WebSocketServer(0);
    await server.start();
    const received: BrowserMessage[] = [];
    const connected = new Promise<WebSocketClient>((resolve) => server!.on('connection', resolve));
    const socket = await handshake(server.getPort());
    const client = await connected;
    handleBrowserMessages(client, (m) => received.push(m));

    socket.write(textFrame('not json'));
    socket.write(textFrame('42'));
    socket.write(textFrame('{"no":"type"}'));
    socket.write(textFrame('{"type":"fps","payload":58}'));
    await new Promise((r) => setTimeout(r, 50));
    expect(received).toEqual([{ type: 'fps', payload: 58 }]);
    socket.destroy();
  });

  it('closes connections that announce oversized frames instead of buffering them', async () => {
    server = new WebSocketServer(0);
    await server.start();
    const socket = await handshake(server.getPort());
    const closed = new Promise<void>((resolve) => socket.on('close', () => resolve()));

    // 64-bit length with the high word set (> 4 GiB) followed by a mask
    const header = Buffer.alloc(14);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeUInt32BE(1, 2);
    header.writeUInt32BE(0, 6);
    socket.write(header);
    await closed;
    expect(MAX_FRAME_PAYLOAD).toBeGreaterThan(1024);
  });
});
