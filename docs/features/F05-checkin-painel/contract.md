# Contrato F05 — Check-in & painel

## Pré-requisitos
- Clone do commit avaliado; `npm run up` em modo padrão. `BASE=http://localhost:3000`.
- Jars `A`, `B`, `P`, `N` (ver contratos F02/F03). Eventos criados/publicados por A pela UI; compras pela vitrine (participante) e pelo `purchaseService` (vitrine). Como F04 roda em paralelo, compras "de parceiro" são simuladas, se preciso, com `docker compose exec -T app npx tsx -e "…purchase({channel:'partner',…})"` — opcional.
- Check-in: `curl -s -b A -c A -d code=<COD> $BASE/org/events/<id>/checkin | grep -o 'class="checkin-result"[^<]*<'`.
- Painel: `curl -s -b A $BASE/org/events/<id> | grep -o 'data-stat="[a-z]*">[^<]*'`.

## Itens

| ID | Tipo | Procedimento | Esperado |
|---|---|---|---|
| C05-01 | http | A cria e publica E1 (lotação 2, `100,00`); N compra com `…0001` (C1, confirmado após ≤ 5 s); outro participante compra com `…0004` (C2, pendente) | estado preparado |
| C05-02 | http | Check-in de C1 | `Entrada liberada` |
| C05-03 | http | Check-in de C1 de novo | `Ingresso já utilizado` |
| C05-04 | http | Check-in de C2 (pendente) | `Ingresso não confirmado` |
| C05-05 | http | Check-in de `ZZZZZZZZ` | `Ingresso inválido para este evento` |
| C05-06 | http | B cria/publica E2; participante compra E2 (C3); A faz check-in de C3 em E1 | `Ingresso inválido para este evento` |
| C05-07 | http | Check-in de C1 em minúsculas (outro ingresso confirmado sem check-in, ex. C4) | aceita (`Entrada liberada`) |
| C05-08 | http | Evento publicado com 1 confirmado e 1 pendente; `update events set status='cancelled'`; check-in do confirmado, do pendente e de `ZZZZZZZZ` | `Evento cancelado`, `Evento cancelado`, `Ingresso inválido para este evento` |
| C05-09 | http | Cenário do passo 9 do brief: E1 lotação 2 a `100,00` com 1 confirmado (web) + 1 recusado; A muda preço para `150,00` e lotação 3; mais 2 compras `…0001` confirmadas; painel | `Confirmados 3`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 400,00` (100 + 150 + 150), `Estornados 0` — valores conferidos com `select status, price_cents, checked_in_at from tickets` |
| C05-10 | http | Após check-in de 1 confirmado, painel | `Check-ins 1`; `Confirmados` inalterado |
| C05-11 | http | Evento com 1 pendente (`…0004`): painel | `Pendentes 1`; `Vagas disponíveis` = lotação − ocupadas |
| C05-12 | http | Evento com ticket `refunded` (via banco) e status `cancelled`: painel | `Estornados 1`, `Vagas disponíveis 0`, `Receita R$ 0,00` se não houver confirmados |
| C05-13 | http | Como B: `GET /org/events/<idE1>` e `POST /org/events/<idE1>/checkin` com C1 | 404 sem nome/números/códigos de E1; ticket inalterado |
| C05-14 | http | Página de gestão de E1 como A | painel e campo de check-in aparecem na página `/org/events/<id>` (R04) |
| C05-15 | cmd | `npm run gates` | exit 0; inclui `checkin.test.ts` e `panel.test.ts` |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| AC-F05-1 | C05-02, C05-03, C05-04, C05-05, C05-06, C05-07, C05-08 |
| AC-F05-2 | C05-09, C05-10, C05-11, C05-12 |
| AC-F05-3 | C05-13 |
| XF-07 | C05-06, C05-13, C05-14 |
| XF-08 | C05-01, C05-02, C05-04, C05-09 |
| (suporte) | C05-15 |
