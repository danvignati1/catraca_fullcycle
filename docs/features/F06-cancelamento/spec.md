# Spec F06 — Cancelamento de evento

PRD: AC-F06-1..4; XF-09 (de F02), XF-10 (de F03) como consumidora. Regras: R04, R05, R08, R11. Base: [ARCHITECTURE.md](../../ARCHITECTURE.md).

## `app/src/cancel/cancelService.ts`
`cancel(orgId, eventId)` em **uma transação**:
1. `lockEvent` (F02) filtrando `organizer_id` → não achou → `not_found` (404).
2. `status !== 'published'` → `invalid_state` (409: `Só é possível cancelar evento publicado`).
3. `UPDATE events SET status='cancelled', cancelled_at=now(), updated_at=now()`.
4. `UPDATE tickets SET status='refunded' WHERE event_id=$1 AND status='confirmed'`.
5. `UPDATE tickets SET status='cancelled' WHERE event_id=$1 AND status='pending'`.
6. COMMIT → retorna contagens.

Por ser síncrono e transacional, a troca de status acontece antes da resposta HTTP (muito abaixo dos 10 s de R11). Como compras também pegam o lock do evento, nenhuma compra entra "no meio" do cancelamento; depois dele, `purchaseService` vê `cancelled` → `event_not_available`. O worker de F03 só altera `pending` (`AND status='pending'`), então resposta tardia do gateway não muda `cancelled`/`refunded`.

## Irreversibilidade e bloqueio de edição
- F02 já recusa editar evento `cancelled` (409) e publicar status ≠ `draft` (409). F06 garante com testes e ajusta a página de gestão: com evento cancelado, **não** renderiza formulário de edição nem botões "Publicar"/"Cancelar evento"; mostra o aviso `Evento cancelado`.
- Nenhuma rota volta o status de `cancelled`.

## UI
Seção **cancelamento** (order 30, `views/org/sections/cancel.ejs`) registrada em `cancel/sections.ts`: para evento `published`, formulário `POST /org/events/:id/cancel` com botão "Cancelar evento" e texto de aviso (irreversível; confirmados serão estornados e pendentes cancelados). Para `draft`, nada; para `cancelled`, `Evento cancelado`.

## Rota
`POST /org/events/:id/cancel` (`requireRole('organizer')` + `loadOwnedEvent`) → sucesso: `302 /org/events/:id` com flash `Evento cancelado. N ingressos estornados e M cancelados.`; `invalid_state` → 409 re-renderizando a página com a mensagem. Linha em `routes.ts`.

## Testes (`app/test/cancel.test.ts`)
Cancela publicado (status e tickets mudam na própria resposta); draft/cancelado → 409; outro organizador → 404; após cancelar: vitrine sem o evento, `/events/:id` 404, `purchaseService` → `event_not_available`, `availableSeats` 0, POST de editar e publicar → 409 sem mudar dados, página sem formulário; ticket pendente com `payment_attempt` vencido aprovado continua `cancelled` após `processDueAttempts()`.
