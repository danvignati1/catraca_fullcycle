#!/usr/bin/env bash
# Gates: typecheck + testes (Vitest contra Postgres de teste) em containers isolados,
# depois checagem dos docs. Exit code ≠ 0 se qualquer etapa falhar.
set -euo pipefail
cd "$(dirname "$0")/.."

# Projeto próprio, para não colidir com o ambiente de dev (nem com outras worktrees).
if [[ -n "${COMPOSE_PROJECT_NAME:-}" && "${COMPOSE_PROJECT_NAME}" != "catraca" ]]; then
  GATES_PROJECT="${COMPOSE_PROJECT_NAME}-gates"
else
  GATES_PROJECT="catraca-gates"
fi
COMPOSE=(docker compose -f docker-compose.test.yml -p "$GATES_PROJECT")

cleanup() {
  "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> [gates] typecheck + testes (projeto ${GATES_PROJECT})"
"${COMPOSE[@]}" up --build --abort-on-container-exit --exit-code-from tests --attach tests

echo "==> [gates] checagem de docs"
node scripts/check-docs.mjs

echo "==> [gates] OK"
