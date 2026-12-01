# Contrato F02 — Gestão de eventos

## Pré-requisitos
- Clone do commit avaliado; `npm run up` (ou com `CATRACA_PORT`/`COMPOSE_PROJECT_NAME` próprios). `BASE=http://localhost:3000`.
- Jars de cookie: `A` (org.a@catraca.dev), `B` (org.b@catraca.dev), `P` (participante@catraca.dev), senha `catraca123`. Login: `curl -s -c $J -b $J -o /dev/null -d 'email=…&password=catraca123' $BASE/login`.
- Datas: `FUT=$(date -d '+30 days' +%Y-%m-%dT20:00)` (macOS: `date -v+30d +%Y-%m-%dT20:00`), `ONTEM=$(date -d '-1 day' +%Y-%m-%dT20:00)`.
- Criar evento: `curl -s -b A -c A -o /dev/null -w '%{http_code} %{redirect_url}' --data-urlencode name=E1 --data-urlencode startsAt=$FUT --data-urlencode venue=Porão -d capacity=2 -d price=100,00 $BASE/org/events/new` → o `redirect_url` termina em `/org/events/<id>`.
- Ingressos ocupando vaga (antes de F03 existir) podem ser inseridos via `docker compose exec -T db psql -U catraca -c "insert into tickets(id,event_id,buyer_email,code,status,price_cents,channel) values (…)"`.

## Itens

| ID | Tipo | Procedimento | Esperado |
|---|---|---|---|
| C02-01 | http | Como A, criar E1 válido (lotação 2, `100,00`, `$FUT`) | 302 → `/org/events/evt_…`; página mostra `E1`, `rascunho`, `R$ 100,00`, lotação 2 |
| C02-02 | http | Criar com campo faltando (sem `venue`), `capacity=0`, `capacity=1.5`, `price=0` (um por vez) | 422 com mensagem de erro; `select count(*) from events` não aumenta |
| C02-03 | http | Criar com `startsAt=$ONTEM` | 422 com `A data de início precisa estar no futuro`; nada gravado |
| C02-04 | http | Editar E1 (`POST /org/events/<id>`) com `startsAt=$ONTEM` | 422, mesma mensagem; data no banco inalterada |
| C02-05 | http | `GET /org/events/<id>` de E1 recém-criado; `select status from events` | status `draft`; página tem botão "Publicar" |
| C02-06 | http | `POST /org/events/<id>/publish`; depois de novo | 1º: 302 e status `published`, página mostra `publicado` e não mostra "Publicar"; 2º: 409, status inalterado |
| C02-07 | http | Inserir 2 tickets (`pending` e `confirmed`) em E1 com lotação 2; editar lotação para 1 | 422 com mensagem de lotação menor que ocupadas; lotação continua 2 |
| C02-08 | http | Mesma situação, editar lotação para 3 e preço para `150,00` | 302; banco: capacity 3, price_cents 15000; tickets existentes mantêm `price_cents` |
| C02-09 | http | Inserir 1 ticket `declined` e 1 `refunded` num evento de lotação 1 sem outros; reduzir não é necessário — editar mantendo lotação 1 | 302 (declined/refunded não ocupam vaga) |
| C02-10 | http | `GET /org/events/<id>` | URL própria por evento com formulário de edição e dados do evento (R04) |
| C02-11 | http | Como B, `GET /org/events` | não contém `E1` nem o id de E1 |
| C02-12 | http | Como B, `GET /org/events/<idE1>`, `POST /org/events/<idE1>` (edição) e `POST /org/events/<idE1>/publish` | 404 `Página não encontrada`; HTML não contém `E1`, `Porão`, `100,00`; evento inalterado |
| C02-13 | http | Como P (participante da seed) e como participante novo criado por `POST /signup`, `GET /org/events` e `GET /org/events/<idE1>`; deslogado, os mesmos | P: 403 `Acesso negado` sem dados de E1; deslogado: 302 para `/login` |
| C02-14 | http | Como A, `GET /org/events` | lista E1 com link para `/org/events/<id>` |
| C02-15 | cmd | `npm run gates` | exit 0; inclui `events.test.ts` |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| AC-F02-1 | C02-01, C02-02 |
| AC-F02-2 | C02-03, C02-04 |
| AC-F02-3 | C02-05, C02-06 |
| AC-F02-4 | C02-07, C02-08, C02-09 |
| AC-F02-5 | C02-01, C02-10 |
| AC-F02-6 | C02-11, C02-12, C02-14 |
| XF-01 | C02-11, C02-13, C02-14 (organizadores da seed entram; participante 403; visitante → login) |
| (suporte) | C02-15 |
