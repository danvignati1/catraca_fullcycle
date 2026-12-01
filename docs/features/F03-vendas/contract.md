# Contrato F03 — Vendas, gateway e vitrine

## Pré-requisitos
- Clone do commit avaliado; `npm run up` em **modo padrão** (sem `GATEWAY_TIME_SCALE`), `BASE=http://localhost:3000`.
- Jars: `A` (org.a), `B` (org.b), `P` (participante da seed), `N` (participante novo via `POST /signup` com `name`, `email`, `password`).
- Criar/publicar evento como A conforme contrato de F02 (`POST /org/events/new`, `POST /org/events/<id>/publish`). `FUT` = data daqui a 30 dias.
- Compra web: `curl -s -b N -c N -o /tmp/out.html -w '%{http_code} %{redirect_url}' -d cardNumber=4000000000000001 $BASE/events/<id>/purchase`.
- Status no banco: `docker compose exec -T db psql -U catraca -tAc "select status, price_cents, code from tickets where event_id='<id>'"`.

## Itens

| ID | Tipo | Procedimento | Esperado |
|---|---|---|---|
| C03-01 | http | Como A criar E1 (lotação 2, `100,00`) sem publicar; deslogado `GET /` e `GET /events/<id>` | vitrine não contém `E1`; página do evento 404 |
| C03-02 | http | Publicar E1; deslogado `GET /` e `GET /events/<id>` | vitrine contém `E1`, `R$ 100,00` e 2 vagas; página do evento tem link para entrar e comprar |
| C03-03 | http | Status `cancelled` setado no banco num evento publicado (`update events set status='cancelled'`); `GET /` e `GET /events/<id>` | some da vitrine; página 404 |
| C03-04 | http | Como N, comprar E1 com `4000000000000001`, medindo o tempo (`-w '%{time_total}'`) | resposta 302 → `/my/tickets` em < 1 s |
| C03-05 | http | Logo em seguida `GET /my/tickets` como N | contém `E1`, `pendente` e um código de 8 caracteres `[A-Z0-9]` |
| C03-06 | http | Recarregar `/my/tickets` a cada 1 s por até 5 s após a compra | aparece `confirmado` em ≤ 5 s |
| C03-07 | http | Novo evento lotação 1 publicado; como N comprar com `4000000000000004`; `GET /events/<id>` como P | página mostra `Ingressos esgotados` no lugar do formulário (pendente ocupa vaga) |
| C03-08 | http | Como P, `POST /events/<id>/purchase` nesse evento com `4000000000000001` | 409 e HTML com `Ingressos esgotados`; nenhum ticket novo no banco |
| C03-09 | http | Após 45 s da compra de C03-07: `/my/tickets` de N e `GET /events/<id>` como P | ingresso `recusado`; página volta a mostrar o formulário (vaga liberada) |
| C03-10 | http | Evento lotação 1, comprar com `4000000000000002`; após 6 s ver status no banco | `declined` |
| C03-11 | http | Comprar com `cardNumber=123` e com `40000000000000011` (17 dígitos) | 422 com `Número do cartão deve ter 16 dígitos`; nenhum ticket criado |
| C03-12 | cmd | `npm run gates`; conferir na saída `gateway.test.ts`, `concurrency.test.ts`, `worker.test.ts` | exit 0; teste de concorrência roda 5 rodadas de 30 compras com lotação 5 → 5 ok / 25 sold_out |
| C03-13 | cmd | Ler `app/src/sales/gateway.ts` e testar: compra `…0003` → banco ainda `pending` após 20 s, `confirmed` entre 30–41 s; compra `…9999` → `declined` em ≤ 6 s | tabela do brief respeitada; nenhuma variável de chave de pagamento usada |
| C03-14 | cmd | Num ticket `pending` com cartão `…0003`, `update tickets set status='cancelled'`; esperar 45 s | continua `cancelled` (worker só altera `pending`) |
| C03-15 | cmd | `select price_cents from tickets` de E1 após A mudar o preço para `150,00` e N comprar de novo (lotação aumentada para 3) | ingresso antigo 10000, novo 15000 |
| C03-16 | http | Como P, `GET /my/tickets` | não contém ingressos de N |
| C03-17 | http | Deslogado: `GET /my/tickets` e `POST /events/<id>/purchase` | 302 para `/login…`; nenhum ticket criado |
| C03-18 | http | Como A, esgotar um evento (lotação 1 + compra pendente), depois editar lotação para 2 | página do evento volta a exibir o formulário; compra seguinte é aceita |
| C03-19 | http | Como A, com 1 pendente + 1 confirmado vendidos pela vitrine em evento de lotação 2, editar lotação para 1 | rejeitado (422) |
| C03-20 | cmd | `select count(distinct code) = count(*) from tickets` | `t` |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| AC-F03-1 | C03-01, C03-02, C03-03 |
| AC-F03-2 | C03-04, C03-05, C03-06 |
| AC-F03-3 | C03-07, C03-09, C03-10 |
| AC-F03-4 | C03-07, C03-08 |
| AC-F03-5 | C03-12 |
| AC-F03-6 | C03-06, C03-10, C03-11, C03-13 |
| AC-F03-7 | C03-14, C03-12 |
| AC-F03-8 | C03-05, C03-15, C03-16, C03-17, C03-20 |
| XF-02 | C03-04, C03-05, C03-16 (participante do `/signup` compra; o da seed não vê) |
| XF-04 | C03-01, C03-02, C03-15, C03-18, C03-19 |
