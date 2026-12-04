import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

async function main() {
  await connectDB();
  const app = createApp();
  const server = app.listen(env.port, () => logger.info(`MediCore HMS API listening on :${env.port} (${env.nodeEnv})`));

  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down…`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (err) => {
  logger.error('Unhandled rejection', err);
});

main().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
