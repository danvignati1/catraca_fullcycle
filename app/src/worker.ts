import { config } from './config';
import { pool } from './db/pool';

// F01: worker ocioso. F03 troca o corpo de tick() por processDueAttempts().
async function tick(): Promise<void> {
  // nada a processar em F01
}

console.log('[worker] worker up');

let running = false;
const timer = setInterval(async () => {
  if (running) return;
  running = true;
  try {
    await tick();
  } catch (err) {
    console.error('[worker] erro no ciclo:', err);
  } finally {
    running = false;
  }
}, config.WORKER_POLL_MS);

const heartbeat = setInterval(() => console.log('[worker] ocioso'), 60_000);

function shutdown(signal: string) {
  console.log(`[worker] ${signal} recebido, encerrando`);
  clearInterval(timer);
  clearInterval(heartbeat);
  pool.end().finally(() => process.exit(0));
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
