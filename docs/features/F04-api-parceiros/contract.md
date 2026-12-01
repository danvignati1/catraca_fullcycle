# Contrato F04 — API de parceiros

## Pré-requisitos
- Clone do commit avaliado; `npm run up` **sem `.env` nem variáveis extras** (modo padrão). `API=http://localhost:3000`, `KEY=catraca-partner-key` (documentada no README/AGENTS.md).
- Eventos criados/publicados como organizador A pela UI (contrato F02). Compras web como participante (contrato F03).
- `jq` opcional; sem ele, comparar o JSON bruto.

## Itens

| ID | Tipo | Procedimento | Esperado |
|---|---|---|---|
| C04-01 | http | Para cada rota (`GET /api/partner/events`, `POST /api/partner/events/x/purchases` com corpo válido, `GET /api/partner/tickets/x`): sem header; com `X-Api-Key: errada` | todas `401` com corpo exatamente `{"error":"unauthorized"}` |
| C04-02 | http | Ambiente recém-subido sem config extra: `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events` | `200` e array JSON (XF-03) |
| C04-03 | http | A cria E1 (lotação 2, `100,00`) sem publicar; listar; `POST …/E1/purchases` válido | E1 ausente da lista; compra `404 {"error":"event_not_available"}` |
| C04-04 | http | A publica E1; listar | E1 presente com exatamente as chaves `id,name,startsAt,priceCents,availableSeats`; `priceCents` 10000; `availableSeats` 2; `startsAt` ISO com offset (ex. `-03:00`) |
| C04-05 | http | `POST /api/partner/events/$E1/purchases` `{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}` medindo `time_total` | `202`, `{ticketId, code, status:"pending"}`, < 1 s; listagem mostra `availableSeats` 1 |
| C04-06 | http | Participante compra E1 na vitrine com `…0001`; listar | `availableSeats` 0; página `/events/$E1` mostra `Ingressos esgotados` (XF-06) |
| C04-07 | http | Nova compra API em E1 com `…0001` | `409 {"error":"sold_out"}` |
| C04-08 | http | Após 45 s de C04-05: `GET /api/partner/tickets/$T2`; listar | `status` `declined`, `checkedIn` false; `availableSeats` 1 |
| C04-09 | http | Comprar E1 pela API com `…0001` (T3); consultar em ≤ 5 s | `confirmed` |
| C04-10 | http | Consultar o ticket comprado na vitrine (id via `select id from tickets where channel='web'`) | `200` com as chaves `ticketId,code,eventId,status,checkedIn` e `status` `confirmed` |
| C04-11 | http | `GET /api/partner/tickets/tkt_naoexiste` | `404 {"error":"ticket_not_found"}` |
| C04-12 | http | Ordem dos erros: (a) `{"buyerEmail":"x","cardNumber":"4000000000000001"}` em evento inexistente; (b) `{"cardNumber":"123",…}`; (c) sem `buyerEmail`; (d) corpo `not json`; (e) válido em evento inexistente; (f) válido em evento esgotado | (a)(b)(c)(d) `422 {"error":"invalid_request"}`; (e) `404 event_not_available`; (f) `409 sold_out` |
| C04-13 | cmd | Duas rodadas: A cria e publica evento novo lotação 5; `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$EV/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' \| sort \| uniq -c` | cada rodada: exatamente `5 202` e `25 409`; banco: 5 tickets no evento |
| C04-14 | cmd | `npm run gates` | exit 0; inclui `partner.test.ts` e o teste de concorrência HTTP |
| C04-15 | http | Evento com status `cancelled` (via banco, pois F06 roda em paralelo): listar e comprar | ausente da lista; compra `404 event_not_available` |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| AC-F04-1 | C04-03, C04-04, C04-05, C04-06, C04-08, C04-15 |
| AC-F04-2 | C04-05 |
| AC-F04-3 | C04-07, C04-12, C04-15 |
| AC-F04-4 | C04-08, C04-10, C04-11 |
| AC-F04-5 | C04-01 |
| AC-F04-6 | C04-13 |
| XF-03 | C04-02 |
| XF-05 | C04-03, C04-04 |
| XF-06 | C04-05, C04-06, C04-08, C04-10 |
| (suporte) | C04-14 |
