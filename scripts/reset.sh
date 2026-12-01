#!/usr/bin/env bash
# Derruba tudo e apaga os dados (volume do banco).
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down -v --remove-orphans
