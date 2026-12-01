#!/usr/bin/env bash
# Rajada de concorrência (passo 15 do brief, AC-F04-6): N POSTs simultâneos na API de parceiros.
#   npm run burst -- <eventId> [n=30]
# Respeita CATRACA_PORT (porta do app no host), PARTNER_API_KEY e CATRACA_API (URL base completa).
# Saída: contagem de status HTTP (`sort | uniq -c`). Lotação 5 e n=30 → "5 202" e "25 409".
set -euo pipefail

if [[ $# -lt 1 || -z "${1:-}" ]]; then
  echo "uso: npm run burst -- <eventId> [n=30]" >&2
  exit 2
fi

EV="$1"
N="${2:-30}"
if ! [[ "$N" =~ ^[0-9]+$ ]] || (( N < 1 )); then
  echo "n deve ser um inteiro positivo (recebido: $N)" >&2
  exit 2
fi
API="${CATRACA_API:-http://localhost:${CATRACA_PORT:-3000}}"
KEY="${PARTNER_API_KEY:-catraca-partner-key}"

echo "==> [burst] ${N} POSTs simultâneos em ${API}/api/partner/events/${EV}/purchases" >&2
seq "$N" | xargs -P "$N" -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST \
  "${API}/api/partner/events/${EV}/purchases" \
  -H "X-Api-Key: ${KEY}" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
