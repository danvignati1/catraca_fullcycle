import { config } from './config';
import { pool } from './db/pool';
import { processDueAttempts } from './sales/gatewayWorker';

// F03: aplica as respostas vencidas do gateway simulado (só a ingressos `pending`).
async function tick(): Promise<void> {
  // Drena em lotes enquanto houver tentativas vencidas (rajadas grandes não atrasam o ciclo seguinte).
  for (;;) {
    const { processed, applied } = await processDueAttempts(50);
    if (processed > 0) console.log(`[worker] ${processed} resposta(s) do gateway processada(s), ${applied} aplicada(s)`);
    if (processed < 50) break;
  }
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

const heartbeat = setInterval(() => console.log('[worker] ativo'), 60_000);

function shutdown(signal: string) {
  console.log(`[worker] ${signal} recebido, encerrando`);
  clearInterval(timer);
  clearInterval(heartbeat);
  pool.end().finally(() => process.exit(0));
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
