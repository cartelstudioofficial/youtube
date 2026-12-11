import http from 'node:http';
import { config } from './config.js';
import { getDb, closeDb } from './db/index.js';
import { ensureStorage } from './lib/storage.js';
import { attachRealtime } from './lib/realtime.js';
import { startRoomCleanup } from './lib/rooms.js';
import { startConsoleCleanup } from './lib/console.js';
import { createApiApp } from './app.js';
import { startGameContentServer } from './game-content.js';

async function main(): Promise<void> {
  await ensureStorage();
  await getDb();
  startRoomCleanup();
  startConsoleCleanup();

  const app = createApiApp();
  const server = http.createServer(app);
  attachRealtime(server);
  server.requestTimeout = 5 * 60 * 1000;
  server.headersTimeout = 30_000;

  const gameServer = await startGameContentServer();
  server.listen(config.port, () => {
    console.log(`[cartel-play] api on http://localhost:${config.port}`);
    console.log(`[cartel-play] public origin ${config.publicOrigin}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[cartel-play] ${signal} received, shutting down`);
    server.close();
    gameServer.close();
    await closeDb().catch(() => undefined);
    setTimeout(() => process.exit(0), 300).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[cartel-play] failed to start', error);
  process.exit(1);
});
