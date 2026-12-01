#!/usr/bin/env bash
# Sobe db + app + worker (migrations e seed rodam no start do app) e espera ficarem saudáveis.
# Respeita CATRACA_PORT (porta no host) e COMPOSE_PROJECT_NAME (instâncias paralelas).
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${CATRACA_PORT:-3000}"
WEB="http://localhost:${PORT}"

if ! docker compose up -d --build --wait --wait-timeout 180; then
  echo "Falha ao subir o ambiente. Logs recentes:" >&2
  docker compose logs --tail 50 >&2 || true
  exit 1
fi

echo "Catraca no ar: ${WEB}"
