import { createApp } from './app.js';
import { env } from './config/env.js';
import { startHandoffTimeouts } from './jobs/handoff-timeout.js';
import { startAppointmentReminders } from './jobs/appointment-reminders.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = createApp();
const stopReminders = startAppointmentReminders();
const stopHandoffs = startHandoffTimeouts();
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Server started');
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  stopReminders();
  stopHandoffs();
  logger.info({ signal }, 'Cerrando el servidor');

  const forceExit = setTimeout(() => {
    logger.error('El cierre excedió el tiempo límite');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  server.close((closeErr) => {
    if (closeErr) {
      logger.error({ err: closeErr }, 'Fallo al cerrar el servidor HTTP');
    }

    void prisma
      .$disconnect()
      .then(() => {
        clearTimeout(forceExit);
        process.exit(0);
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'Fallo al desconectar Prisma');
        clearTimeout(forceExit);
        process.exit(1);
      });
  });
}

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
