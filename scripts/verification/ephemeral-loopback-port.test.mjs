import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import test from 'node:test';
import { findAvailableLoopbackPort } from './ephemeral-loopback-port.mjs';

test('returns an available IPv4 loopback port and releases its probe socket', async () => {
  const port = await findAvailableLoopbackPort();
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);

  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    assert.equal(server.address().port, port);
  } finally {
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }
});
