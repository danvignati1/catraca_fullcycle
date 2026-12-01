# Spec F03 — Vendas, gateway simulado e vitrine

PRD: AC-F03-1..8; XF-02 (de F01) e XF-04 (de F02) como consumidora; provedora de XF-06, XF-08, XF-10. Regras: R02, R03, R05, R06, R07, R08, R09 (e base de R11). Base: [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Serviços (`app/src/sales/`)

### `availability.ts`
- `availableSeats(event, occupied)` = `event.status === 'cancelled' ? 0 : max(0, capacity − occupied)` (R05).
- `listOnSale()` → eventos `status='published'` ordenados por `starts_at`, cada um com `occupied` e `availableSeats` (uma query com `LEFT JOIN`/subselect contando `pending+confirmed`). Usado pela vitrine e por F04.
- `getOnSale(eventId)` → idem para um evento, ou `null` se inexistente/rascunho/cancelado.

### `gateway.ts` (simulado)
`decide(cardNumber, scale = config.GATEWAY_TIME_SCALE): {outcome: 'approved'|'declined', delayMs}` pelos 4 últimos dígitos:

| Final | outcome | atraso (ms, antes de × scale) |
|---|---|---|
| `0001` | approved | aleatório em [2000, 5000] |
| `0002` | declined | [2000, 5000] |
| `0003` | approved | [30000, 40000] |
| `0004` | declined | [30000, 40000] |
| outro | declined | [2000, 5000] |

No modo padrão (`scale=1`) o atraso "2–5 s" é contado da compra até o worker aplicar; para caber em "confirmado em até 5 s" o sorteio usa [2000, 4500] e o worker roda a cada 250 ms. Nenhuma chave/credencial é lida.

### `purchaseService.ts`
```ts
purchase(input: { eventId: string; buyerEmail: string; cardNumber: string; channel: 'web'|'partner'; userId?: string })
  : Promise<{ ok: true; ticket: TicketRow } | { ok: false; error: 'invalid_request'|'event_not_available'|'sold_out' }>
```
Ordem (igual à API): 1) valida `buyerEmail` (`isEmail`) e `cardNumber` (`/^\d{16}$/`) → `invalid_request` **sem tocar no banco**; 2) transação: `lockEvent` (F02) — inexistente ou `status ≠ 'published'` → `event_not_available`; 3) `occupiedSeats` ≥ `capacity` → `sold_out`; 4) insere ticket (`pending`, `price_cents = event.price_cents`, `code = newTicketCode()` com retry em violação UNIQUE, `card_last4`) e `payment_attempts(outcome, due_at = now() + delayMs)`; COMMIT. Retorno imediato (R06).

**R07**: o `FOR UPDATE` no evento serializa compras concorrentes do mesmo evento; contar + inserir acontecem sob o lock, então ocupadas ≤ lotação. Pool do pg com `max: 40` evita esgotar conexões numa rajada de 30.

### Worker (`gatewayWorker.ts` + `src/worker.ts`)
`processDueAttempts(limit = 50)`: em transação, `SELECT … FROM payment_attempts WHERE processed_at IS NULL AND due_at <= now() ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT $1`; para cada: `UPDATE tickets SET status = (approved ? 'confirmed' : 'declined'), updated_at = now() WHERE id = $1 AND status = 'pending'` e `UPDATE payment_attempts SET processed_at = now()`. Ingresso que não está `pending` não muda (R08/R11). `src/worker.ts` chama em loop a cada `WORKER_POLL_MS`, com log e tratamento de erro (não morre).

### `ticketService.ts`
`getById(id)`, `listByUser(userId)` (com nome/data do evento), `toApi(ticket)` → `{ticketId, code, eventId, status, checkedIn}` (usado por F04).

## Rotas (`app/src/sales/router.ts`)

| Rota | Acesso | Comportamento |
|---|---|---|
| `GET /` | público | Vitrine: `listOnSale()`; cada card com nome, data, local, preço (`R$`), vagas disponíveis e link `/events/:id`. Se `availableSeats = 0`, mostra `Ingressos esgotados`. Sem eventos: "Nenhum evento à venda". |
| `GET /events/:id` | público | `getOnSale` ou 404. Mostra dados e: visitante → link "Entre para comprar" (`/login?next=/events/:id`); participante → formulário `cardNumber` + botão "Comprar ingresso" se houver vaga, senão `Ingressos esgotados` **no lugar do formulário**; organizador → aviso "Organizadores não compram ingressos". |
| `POST /events/:id/purchase` | `requireRole('participant')` | `purchase({channel:'web', userId, buyerEmail: user.email, cardNumber})`. ok → `302 /my/tickets` com flash `Compra recebida! Status: pendente`. `sold_out` → 409 re-renderizando a página do evento com `Ingressos esgotados`. `invalid_request` → 422 com `Número do cartão deve ter 16 dígitos`. `event_not_available` → 404. |
| `GET /my/tickets` | `requireRole('participant')` | "Meus ingressos": tabela com evento (nome + data), status (rótulo pt de `STATUS_LABELS`, ex. `pendente`, `confirmado`) e código, só do usuário logado, mais recentes primeiro. Sem cache. Cada linha `<tr data-event-id="evt_…" data-status="pending|confirmed|…">` e o código em `<td class="ticket-code">CODIGO</td>` (âncoras estáveis para o fluxo automatizado). |

Visitante em rotas de participante → `302 /login?next=…` (F01).

## Testes
- `gateway.test.ts`: tabela de finais e intervalos (scale 1, sem esperar — só valida `delayMs`).
- `purchase.test.ts`: validação antes do banco; draft/cancelled → `event_not_available`; sold out; preço gravado; código único 8 chars; pendente ocupa vaga; recusa libera.
- `concurrency.test.ts` (**R07**): 5 rodadas × evento novo lotação 5 × `Promise.all` de 30 `purchase` → exatamente 5 ok / 25 `sold_out` e `count(pending+confirmed) = 5`. Também 30 POSTs web concorrentes de 30 participantes numa rodada.
- `worker.test.ts`: aprovado→confirmed, recusado→declined, ticket `cancelled`/`refunded` não muda.
- `storefront.test.ts`: vitrine lista só published; página 404 para draft/cancelled; fluxo web compra→meus ingressos pendente→(processDueAttempts)→confirmado; esgotado no lugar do form e no POST; visitante redirecionado.
