// Variáveis de ambiente com defaults: nada aqui exige .env nem chave real.
function str(name: string, fallback: string): string {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
}

export const config = {
  DATABASE_URL: str('DATABASE_URL', 'postgres://catraca:catraca@db:5432/catraca'),
  PORT: num('PORT', 3000),
  SESSION_SECRET: str('SESSION_SECRET', 'catraca-dev-secret'),
  PARTNER_API_KEY: str('PARTNER_API_KEY', 'catraca-partner-key'),
  GATEWAY_TIME_SCALE: num('GATEWAY_TIME_SCALE', 1),
  WORKER_POLL_MS: num('WORKER_POLL_MS', 250),
  TZ: str('TZ', 'America/Sao_Paulo'),
  NODE_ENV: str('NODE_ENV', 'development'),
};
