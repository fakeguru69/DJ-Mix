import { createServer } from 'node:net';

/**
 * Ask the OS for an available IPv4 loopback port, then release the probe socket.
 * The caller should start its server promptly; as with any bind-close handoff,
 * another process could theoretically claim the port in between.
 */
export async function findAvailableLoopbackPort() {
  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      const onError = (error) => {
        server.off('listening', onListening);
        reject(error);
      };
      server.once('listening', onListening);
      server.once('error', onError);
      server.listen(0, '127.0.0.1');
    });
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('OS did not return an IPv4 loopback port');
    }
    return address.port;
  } finally {
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }
}
