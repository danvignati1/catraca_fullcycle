#!/usr/bin/env bash
# Derruba tudo que o `up` subiu. Mantém o volume do banco (a seed é idempotente).
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down --remove-orphans
