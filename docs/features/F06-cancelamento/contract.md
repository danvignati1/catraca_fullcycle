# Contrato F06 — Cancelamento

## Pré-requisitos
- Clone do commit avaliado; `npm run up` em modo padrão. `BASE=http://localhost:3000`.
- Jars `A`, `B`, `N` (ver F02/F03). Eventos criados/publicados por A pela UI; compras pela vitrine por participantes (F04 roda em paralelo; compras "de parceiro" usam o mesmo `purchaseService`).
- Status: `docker compose exec -T db psql -U catraca -tAc "select code, status from tickets where event_id='<id>'"`.

## Itens

| ID | Tipo | Procedimento | Esperado |
|---|---|---|---|
| C06-01 | http | A cria e publica E3 (lotação 5, `50,00`); participante 1 compra com `…0003` (T5, pendente lento); participante 2 compra com `…0001` (T6); esperar T6 `confirmed` | estado preparado (antes de 30 s de T5) |
| C06-02 | http | `GET /org/events/<E3>` como A | seção com botão "Cancelar evento" |
| C06-03 | http | `POST /org/events/<E3>/cancel` e, na sequência imediata, consultar o banco | 302; evento `cancelled`; T6 `refunded`; T5 `cancelled` (≤ 10 s, na prática já na resposta) |
| C06-04 | http | Deslogado `GET /` e `GET /events/<E3>` | E3 ausente da vitrine; página 404 |
| C06-05 | http | Como participante, `POST /events/<E3>/purchase` com `…0001` | recusado (404), nenhum ticket novo |
| C06-06 | http | `GET /org/events/<E3>` como A | sem formulário de edição (`name="capacity"` ausente), sem "Publicar", sem "Cancelar evento"; mostra `Evento cancelado` |
| C06-07 | http | `POST /org/events/<E3>` (edição válida com data futura) e `POST /org/events/<E3>/publish` | 409 nos dois; `select status, name, capacity from events` inalterado |
| C06-08 | http | `POST /org/events/<E3>/cancel` de novo | 409, nada muda |
| C06-09 | http | Evento em rascunho: `POST /org/events/<id>/cancel` | 409; status continua `draft` |
| C06-10 | cmd | Aguardar 45 s após a compra de T5; consultar banco | T5 continua `cancelled`; T6 continua `refunded` |
| C06-11 | cmd | `select count(*) from tickets where event_id='<E3>' and status in ('pending','confirmed')` e (se F05 presente) painel `Vagas disponíveis` | 0 ocupadas; vagas disponíveis 0 (R05) |
| C06-12 | http | Como B: `POST /org/events/<E3>/cancel` em evento publicado de A (novo E7); `GET /org/events/<E3>` | 404 sem dados; E7 continua `published` |
| C06-13 | cmd | `npm run gates` | exit 0; inclui `cancel.test.ts` (com resposta tardia do gateway processada após o cancelamento) |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| AC-F06-1 | C06-02, C06-03, C06-04, C06-08, C06-09 |
| AC-F06-2 | C06-03, C06-10 |
| AC-F06-3 | C06-06, C06-07 |
| AC-F06-4 | C06-05, C06-11 |
| XF-09 | C06-02, C06-06, C06-12 |
| XF-10 | C06-01, C06-03, C06-04, C06-05, C06-10, C06-13 |
