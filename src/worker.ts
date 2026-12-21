import { bootstrapWorker, stopWorker } from './server/worker';
import { logger } from './server/logger';

async function main() {
  await bootstrapWorker();
  // Keep the process alive even though scheduler/sampler timers are unref'd.
  setInterval(() => undefined, 60_000);
  logger.info('worker started');
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void stopWorker()
      .catch(() => undefined)
      .finally(() => process.exit(0));
  });
}

void main().catch((error) => {
  logger.error({ err: error }, 'worker failed to start');
  process.exit(1);
});
