#!/usr/bin/env bash
# Fluxo do avaliador (passos 2–16 do brief) automatizado via HTTP, com tempos reais do gateway.
# Uso: WEB=http://localhost:3000 API=http://localhost:3000 KEY=catraca-partner-key scripts/evaluator-flow.sh
# Pré-requisito: produto no ar (npm run up). Leva ~3 minutos (espera os cartões lentos).
set -uo pipefail

WEB="${WEB:-http://localhost:${CATRACA_PORT:-3000}}"
API="${API:-$WEB}"
KEY="${KEY:-catraca-partner-key}"
PASS="catraca123"
BURST_ROUNDS="${BURST_ROUNDS:-2}"
RUN="$(date +%s)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

FAILS=0; PASSES=0
ok()   { PASSES=$((PASSES+1)); printf '  \033[32mOK\033[0m   %s\n' "$*"; }
fail() { FAILS=$((FAILS+1));  printf '  \033[31mFAIL\033[0m %s\n' "$*"; }
step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
check() { local desc="$1"; shift; if "$@"; then ok "$desc"; else fail "$desc"; fi; }
now() { node -e 'console.log(Date.now())'; }
since() { echo $(( ( $(now) - $1 ) / 1000 )); }
sleep_until() { local t0=$1 secs=$2; while [ "$(since "$t0")" -lt "$secs" ]; do sleep 1; done; }
dt() { node -e "const d=new Date(Date.now()+($1)*864e5);const p=n=>String(n).padStart(2,'0');console.log(d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T20:00')"; }
FUT="$(dt 32)"; ONTEM="$(dt -1)"

jar() { echo "$TMP/$1.jar"; }
login() { rm -f "$(jar "$1")"; curl -s -c "$(jar "$1")" -b "$(jar "$1")" -o /dev/null -w '%{http_code}' --data-urlencode "email=$2" --data-urlencode "password=$PASS" "$WEB/login"; }
get() { curl -s -b "$(jar "$1")" -c "$(jar "$1")" "$WEB$2"; }
get_anon() { curl -s "$WEB$1"; }
# create_event <jar> <name> <capacity> <price> <startsAt> -> prints "code location"
create_event() { curl -s -b "$(jar "$1")" -c "$(jar "$1")" -o /dev/null -w '%{http_code} %{redirect_url}' \
  --data-urlencode "name=$2" --data-urlencode "startsAt=$5" --data-urlencode "venue=Local $2" \
  --data-urlencode "capacity=$3" --data-urlencode "price=$4" "$WEB/org/events/new"; }
edit_event() { curl -s -b "$(jar "$1")" -c "$(jar "$1")" -o /dev/null -w '%{http_code}' \
  --data-urlencode "name=$3" --data-urlencode "startsAt=$FUT" --data-urlencode "venue=Local $3" \
  --data-urlencode "capacity=$4" --data-urlencode "price=$5" "$WEB/org/events/$2"; }
post() { curl -s -b "$(jar "$1")" -c "$(jar "$1")" -o /dev/null -w '%{http_code}' -X POST "$WEB$2"; }
api_list() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
api_buy() { curl -s -w '\n%{http_code}' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" \
  -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
api_ticket() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const o=JSON.parse(s);const v=($1);console.log(v===undefined?'':typeof v==='object'?JSON.stringify(v):v)})"; }
ev_field() { api_list | json "(o.find(e=>e.id==='$1')||{}).$2"; }
ev_listed() { [ -n "$(api_list | json "(o.find(e=>e.id==='$1')||{}).id")" ]; }
id_by_name() { api_list | json "(o.find(e=>e.name==='$1')||{}).id"; }
stat() { get "$1" "/org/events/$2" | grep -o "data-stat=\"$3\"[^>]*>[^<]*" | sed 's/.*>//' | xargs; }
checkin() { curl -s -b "$(jar "$1")" -c "$(jar "$1")" --data-urlencode "code=$3" "$WEB/org/events/$2/checkin" \
  | grep -o 'class="checkin-result"[^>]*>[^<]*' | sed 's/.*>//'; }
wait_ticket() { local id=$1 want=$2 secs=$3 t0; t0=$(now); while [ "$(since "$t0")" -le "$secs" ]; do
  [ "$(api_ticket "$id" | json o.status)" = "$want" ] && return 0; sleep 0.5; done; return 1; }
contains() { grep -qF -- "$2" <<<"$1"; }
not_contains() { ! grep -qF -- "$2" <<<"$1"; }

step "Pré: logins da seed"
check "login organizador A" [ "$(login A org.a@catraca.dev)" = 302 ]
check "login organizador B" [ "$(login B org.b@catraca.dev)" = 302 ]
check "login participante seed" [ "$(login S participante@catraca.dev)" = 302 ]

step "Passo 2: E1 rascunho fora da vitrine e da API"
E1N="E1 Jazz $RUN"
read -r code loc <<<"$(create_event A "$E1N" 2 "100,00" "$FUT")"
E1="${loc##*/}"
check "criar E1 → 302 (/org/events/$E1)" [ "$code" = 302 ]
check "vitrine deslogada sem E1" not_contains "$(get_anon /)" "$E1N"
check "API sem E1" not_contains "$(api_list)" "$E1"

step "Passo 3: data de ontem rejeitada"
read -r code _ <<<"$(create_event A "Ontem $RUN" 2 "10,00" "$ONTEM")"
check "criar com data de ontem rejeitado (HTTP $code)" [ "$code" != 302 ]

step "Passo 4: publicar E1"
check "publicar E1" [ "$(post A "/org/events/$E1/publish")" = 302 ]
check "vitrine mostra E1" contains "$(get_anon /)" "$E1N"
check "API availableSeats 2" [ "$(ev_field "$E1" availableSeats)" = 2 ]
check "API priceCents 10000" [ "$(ev_field "$E1" priceCents)" = 10000 ]

step "Passo 5: participante novo compra na vitrine (0001)"
PEMAIL="novo$RUN@example.com"
curl -s -c "$(jar N)" -b "$(jar N)" -o /dev/null --data-urlencode "name=Novo $RUN" --data-urlencode "email=$PEMAIL" --data-urlencode "password=$PASS" "$WEB/signup"
code=$(curl -s -b "$(jar N)" -c "$(jar N)" -o /dev/null -w '%{http_code}' -d cardNumber=4000000000000001 "$WEB/events/$E1/purchase")
T_BUY5=$(now)
check "compra web → 302 ($code)" [ "$code" = 302 ]
row=$(get N /my/tickets | tr -d '\n' | grep -o "<tr[^>]*data-event-id=\"$E1\"[^>]*>.*" | head -c 2000)
check "Meus ingressos: pendente" contains "$(get N /my/tickets)" "pendente"
C1=$(grep -o 'class="ticket-code">[A-Z0-9]*' <<<"$row" | head -1 | sed 's/.*>//')
check "código C1 ($C1)" [ -n "$C1" ]
confirmed=no
while [ "$(since "$T_BUY5")" -le 5 ]; do contains "$(get N /my/tickets)" "confirmado" && { confirmed=yes; break; }; sleep 0.5; done
check "confirmado em ≤5s" [ "$confirmed" = yes ]

step "Passo 6: compra API 0004"
out=$(api_buy "$E1" t2@example.com 4000000000000004); T_BUY6=$(now)
check "202" [ "$(tail -1 <<<"$out")" = 202 ]
body=$(head -1 <<<"$out")
check "status pending" [ "$(json o.status <<<"$body")" = pending ]
T2=$(json o.ticketId <<<"$body"); C2=$(json o.code <<<"$body")
check "availableSeats 0" [ "$(ev_field "$E1" availableSeats)" = 0 ]

step "Passo 7: esgotado (<30s)"
out=$(api_buy "$E1" t3@example.com 4000000000000001)
check "API 409" [ "$(tail -1 <<<"$out")" = 409 ]
check "API sold_out" contains "$(head -1 <<<"$out")" '"sold_out"'
check "vitrine mostra Ingressos esgotados" contains "$(get N "/events/$E1")" "Ingressos esgotados"
check "ainda antes de 30s ($(since "$T_BUY6")s)" [ "$(since "$T_BUY6")" -lt 30 ]

step "Passo 8: T2 recusado após 45s, T3 confirmado"
sleep_until "$T_BUY6" 45
check "T2 declined" [ "$(api_ticket "$T2" | json o.status)" = declined ]
check "availableSeats 1" [ "$(ev_field "$E1" availableSeats)" = 1 ]
out=$(api_buy "$E1" t3@example.com 4000000000000001); T3=$(head -1 <<<"$out" | json o.ticketId)
check "T3 202" [ "$(tail -1 <<<"$out")" = 202 ]
check "T3 confirmed ≤5s" wait_ticket "$T3" confirmed 5

step "Passo 9: lotação e preço"
check "reduzir lotação para 1 rejeitado" [ "$(edit_event A "$E1" "$E1N" 1 "100,00")" != 302 ]
check "preço 150 e lotação 3 aceito" [ "$(edit_event A "$E1" "$E1N" 3 "150,00")" = 302 ]
out=$(api_buy "$E1" t4@example.com 4000000000000001); T4=$(head -1 <<<"$out" | json o.ticketId)
check "T4 confirmed" wait_ticket "$T4" confirmed 6
check "painel Confirmados 3" [ "$(stat A "$E1" confirmed)" = 3 ]
check "painel Pendentes 0" [ "$(stat A "$E1" pending)" = 0 ]
check "painel Check-ins 0" [ "$(stat A "$E1" checkins)" = 0 ]
check "painel Vagas 0" [ "$(stat A "$E1" available)" = 0 ]
check "painel Receita R\$ 350,00 ($(stat A "$E1" revenue))" [ "$(stat A "$E1" revenue)" = 'R$ 350,00' ]
check "painel Estornados 0" [ "$(stat A "$E1" refunded)" = 0 ]

step "Passo 10: check-in"
check "C1 → Entrada liberada" [ "$(checkin A "$E1" "$C1")" = "Entrada liberada" ]
check "C1 → Ingresso já utilizado" [ "$(checkin A "$E1" "$C1")" = "Ingresso já utilizado" ]
check "C2 → Ingresso não confirmado" [ "$(checkin A "$E1" "$C2")" = "Ingresso não confirmado" ]
check "ZZZZZZZZ → inválido" [ "$(checkin A "$E1" ZZZZZZZZ)" = "Ingresso inválido para este evento" ]
check "painel Check-ins 1" [ "$(stat A "$E1" checkins)" = 1 ]

step "Passo 11: isolamento entre organizadores"
check "B: lista sem E1" not_contains "$(get B /org/events)" "$E1N"
pg=$(get B "/org/events/$E1")
check "B: URL de E1 sem nome" not_contains "$pg" "$E1N"
check "B: URL de E1 sem código C1" not_contains "$pg" "$C1"
check "B: URL de E1 sem painel" not_contains "$pg" 'data-stat='
E2N="E2 B $RUN"
read -r code loc <<<"$(create_event B "$E2N" 1 "20,00" "$FUT")"; E2loc="${loc##*/}"
check "B publica E2" [ "$(post B "/org/events/$E2loc/publish")" = 302 ]
E2=$(id_by_name "$E2N")
check "E2 na API" [ "$E2" = "$E2loc" ]
C3=$(api_buy "$E2" c3@example.com 4000000000000001 | head -1 | json o.code)
pg=$(get S "/org/events/$E1"); check "participante seed: sem dados de E1" not_contains "$pg" "$E1N"
pg=$(get_anon "/org/events/$E1"); check "deslogado: sem dados de E1" not_contains "$pg" "$E1N"
check "A: C3 em E1 → inválido" [ "$(checkin A "$E1" "$C3")" = "Ingresso inválido para este evento" ]

step "Passo 12–14: cancelamento de E3"
E3N="E3 Cancel $RUN"
read -r code loc <<<"$(create_event A "$E3N" 5 "50,00" "$FUT")"; E3="${loc##*/}"
check "publica E3" [ "$(post A "/org/events/$E3/publish")" = 302 ]
out=$(api_buy "$E3" t5@example.com 4000000000000003); T_BUY_T5=$(now); T5=$(head -1 <<<"$out" | json o.ticketId)
out=$(api_buy "$E3" t6@example.com 4000000000000001); T6=$(head -1 <<<"$out" | json o.ticketId); C6=$(head -1 <<<"$out" | json o.code)
check "T6 confirmed" wait_ticket "$T6" confirmed 6
check "ainda antes de 30s de T5 ($(since "$T_BUY_T5")s)" [ "$(since "$T_BUY_T5")" -lt 30 ]
check "cancelar E3 → 302" [ "$(post A "/org/events/$E3/cancel")" = 302 ]
check "E3 fora da vitrine" not_contains "$(get_anon /)" "$E3N"
if ev_listed "$E3"; then fail "E3 ausente da API"; else ok "E3 ausente da API"; fi
out=$(api_buy "$E3" t7@example.com 4000000000000001)
check "compra E3 → 404" [ "$(tail -1 <<<"$out")" = 404 ]
check "compra E3 → event_not_available" contains "$(head -1 <<<"$out")" event_not_available
check "T6 refunded ≤10s" wait_ticket "$T6" refunded 10
check "T5 cancelled ≤10s" wait_ticket "$T5" cancelled 10
check "gestão de E3 sem formulário de edição" not_contains "$(get A "/org/events/$E3")" 'name="capacity"'
sleep_until "$T_BUY_T5" 45
check "T5 continua cancelled após 45s" [ "$(api_ticket "$T5" | json o.status)" = cancelled ]
r=$(checkin A "$E3" "$C6"); pg=$(get A "/org/events/$E3")
if [ "$r" = "Evento cancelado" ] || { [ -z "$r" ] && contains "$pg" "Evento cancelado"; }; then ok "C6 → Evento cancelado"; else fail "C6 → Evento cancelado (got '$r')"; fi
check "E3 Confirmados 0" [ "$(stat A "$E3" confirmed)" = 0 ]
check "E3 Pendentes 0" [ "$(stat A "$E3" pending)" = 0 ]
check "E3 Check-ins 0" [ "$(stat A "$E3" checkins)" = 0 ]
check "E3 Vagas 0" [ "$(stat A "$E3" available)" = 0 ]
check "E3 Receita R\$ 0,00" [ "$(stat A "$E3" revenue)" = 'R$ 0,00' ]
check "E3 Estornados 1" [ "$(stat A "$E3" refunded)" = 1 ]

step "Passo 15: rajada de 30 compras simultâneas (lotação 5) × $BURST_ROUNDS"
for r in $(seq 1 "$BURST_ROUNDS"); do
  N="E-burst-$r $RUN"
  read -r code loc <<<"$(create_event A "$N" 5 "10,00" "$FUT")"; EV="${loc##*/}"
  post A "/org/events/$EV/publish" >/dev/null
  res=$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$EV/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c | xargs)
  check "rodada $r: '$res'" [ "$res" = "5 202 25 409" ]
  t0=$(now); good=no
  while [ "$(since "$t0")" -le 10 ]; do
    [ "$(stat A "$EV" confirmed)" = 5 ] && [ "$(stat A "$EV" available)" = 0 ] && { good=yes; break; }; sleep 1; done
  check "rodada $r: painel Confirmados 5 / Vagas 0 em ≤10s" [ "$good" = yes ]
done

step "Passo 16: autenticação e erros da API"
for spec in "GET /api/partner/events" "POST /api/partner/events/$E1/purchases" "GET /api/partner/tickets/$T2"; do
  m=${spec%% *}; p=${spec#* }
  for hdr in "" "X-Api-Key: errada"; do
    out=$(curl -s -w '\n%{http_code}' -X "$m" ${hdr:+-H "$hdr"} -H 'Content-Type: application/json' \
      -d '{"buyerEmail":"x@example.com","cardNumber":"4000000000000001"}' "$API$p")
    check "$m $p [${hdr:-sem header}] → 401 unauthorized" [ "$(tail -1 <<<"$out")|$(head -1 <<<"$out")" = '401|{"error":"unauthorized"}' ]
  done
done
out=$(api_buy "$E1" x@example.com 123)
check "cardNumber 123 → 422 invalid_request" [ "$(tail -1 <<<"$out")|$(head -1 <<<"$out")" = '422|{"error":"invalid_request"}' ]
out=$(curl -s -w '\n%{http_code}' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/tkt_naoexiste")
check "ticket inexistente → 404 ticket_not_found" [ "$(tail -1 <<<"$out")|$(head -1 <<<"$out")" = '404|{"error":"ticket_not_found"}' ]

printf '\n\033[1mResultado: %d OK, %d FAIL\033[0m\n' "$PASSES" "$FAILS"
[ "$FAILS" -eq 0 ]
