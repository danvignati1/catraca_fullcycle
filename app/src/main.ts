import { config } from './config';
import { migrate } from './db/migrate';
import { pool } from './db/pool';
import { seed } from './db/seed';
import { createApp } from './server';

// migrate → seed → listen
const applied = await migrate();
console.log(applied.length ? `[app] migrations aplicadas: ${applied.join(', ')}` : '[app] migrations em dia');
await seed();
console.log('[app] seed ok');

const server = createApp().listen(config.PORT, () => {
  console.log(`[app] ouvindo na porta ${config.PORT}`);
});

function shutdown(signal: string) {
  console.log(`[app] ${signal} recebido, encerrando`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
