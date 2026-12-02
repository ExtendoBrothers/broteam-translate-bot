jest.mock('../src/utils/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock('../src/utils/puppeteer', () => ({
  loadPuppeteer: jest.fn(),
}));

import { AddressInfo } from 'net';
import type { ConnectionTransport } from 'puppeteer-core';
import { WebSocketServer } from 'ws';
import { connectToFirefox } from '../src/server/firefoxConnection';
import { loadPuppeteer } from '../src/utils/puppeteer';

describe('Firefox connection', () => {
  afterEach(() => jest.restoreAllMocks());

  it('forwards the Firefox WebDriver BiDi status and error exchange through the WebSocket transport', async () => {
    const statusRequest = { id: 1, method: 'session.status' };
    const sessionRequest = { id: 2, method: 'session.new' };
    const statusResponse = {
      id: statusRequest.id,
      type: 'success',
      result: { ready: false, message: 'Session already started' },
    };
    const errorResponse = {
      id: sessionRequest.id,
      type: 'error',
      error: 'session not created',
      message: 'Maximum number of active sessions',
    };
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise<void>(resolve => server.once('listening', resolve));
    const receivedRequest = jest.fn();
    const receivedResponse = jest.fn();
    server.on('connection', socket => {
      socket.on('message', data => {
        const request = JSON.parse(data.toString()) as { id: number; method: string };
        receivedRequest(request);
        socket.send(JSON.stringify(request.method === 'session.status' ? statusResponse : errorResponse));
      });
    });

    const connect = jest.fn(async options => {
      expect(options.protocol).toBe('webDriverBiDi');
      const transport = options.transport as ConnectionTransport;

      return new Promise((resolve, reject) => {
        transport.onmessage = message => {
          const response = JSON.parse(message);
          receivedResponse(response);
          if (response.id === statusRequest.id) {
            transport.send(JSON.stringify(sessionRequest));
          } else {
            reject(new Error(response.message));
          }
        };
        transport.send(JSON.stringify(statusRequest));
      });
    });
    jest.mocked(loadPuppeteer).mockResolvedValue({ connect } as never);

    try {
      const endpoint = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/session`;
      await expect(connectToFirefox(endpoint)).rejects.toThrow(
        'Firefox already has an active automation session',
      );
      expect(receivedRequest).toHaveBeenCalledTimes(2);
      expect(receivedRequest).toHaveBeenNthCalledWith(1, statusRequest);
      expect(receivedRequest).toHaveBeenNthCalledWith(2, sessionRequest);
      expect(receivedResponse).toHaveBeenCalledTimes(2);
      expect(receivedResponse).toHaveBeenCalledWith(statusResponse);
      expect(receivedResponse).toHaveBeenCalledWith(errorResponse);
    } finally {
      for (const client of server.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });

  it('closes failed connection attempts when another automation session is active', async () => {
    // Real puppeteer-core is ESM-only and cannot be loaded by Jest, so simulate its rejection of the busy session.
    jest.mocked(loadPuppeteer).mockResolvedValue({
      connect: jest.fn().mockRejectedValue(
        new Error('session not created: Maximum number of active sessions'),
      ),
    } as never);
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise<void>(resolve => server.once('listening', resolve));
    const closed: Promise<void>[] = [];
    server.on('connection', socket => {
      closed.push(new Promise<void>(resolve => socket.once('close', () => resolve())));
    });

    try {
      const endpoint = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/session`;
      for (let i = 0; i < 2; i++) {
        await expect(connectToFirefox(endpoint)).rejects.toThrow('Firefox already has an active automation session');
      }
      await Promise.all(closed);
      expect(closed).toHaveLength(2);
      expect(server.clients.size).toBe(0);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });
});
