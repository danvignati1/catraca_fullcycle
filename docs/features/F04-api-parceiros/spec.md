# Spec F04 — API de parceiros

PRD: AC-F04-1..6; XF-03 (de F01), XF-05 (de F02), XF-06 (de F03) como consumidora. Regras: R02, R05, R06, R07, R08. Base: [ARCHITECTURE.md](../../ARCHITECTURE.md). Contrato HTTP **fixo** pelo brief.

## Módulo `app/src/partner/`
- `auth.ts` — `partnerAuth`: lê `X-Api-Key`; ausente ou ≠ `config.PARTNER_API_KEY` (comparação `crypto.timingSafeEqual` em buffers de mesmo tamanho) → `401 {"error":"unauthorized"}`. Aplicado a **todo** `/api/partner/*`, antes de validar corpo ou rota (inclusive rotas inexistentes sob o prefixo).
- `router.ts` — montado em `/api/partner` com `express.json()`; JSON malformado → 422 `invalid_request` (handler de erro do body-parser no router, depois da auth).

## Rotas

### `GET /api/partner/events` → 200
`listOnSale()` (F03) mapeado para `{ id, name, startsAt, priceCents, availableSeats }`; `startsAt` via `toIsoOffset` (`2026-12-05T21:00:00-03:00`). Array vazio se nada à venda. Só `published` (rascunho e cancelado nunca aparecem).

### `POST /api/partner/events/:eventId/purchases`
Corpo `{ buyerEmail, cardNumber }` (strings). Ordem após a chave:
1. Corpo não-objeto, campo ausente/não-string, e-mail inválido ou `cardNumber` ≠ `/^\d{16}$/` → **422** `{"error":"invalid_request"}`.
2. `purchaseService.purchase({channel:'partner', eventId, buyerEmail, cardNumber})` (sem `userId`):
   - `event_not_available` → **404** `{"error":"event_not_available"}`
   - `sold_out` → **409** `{"error":"sold_out"}`
   - ok → **202** `{ ticketId, code, status: "pending" }`

### `GET /api/partner/tickets/:ticketId`
`ticketService.getById` → 200 `{ ticketId, code, eventId, status, checkedIn }` (`checkedIn = checked_in_at != null`), qualquer canal; inexistente → **404** `{"error":"ticket_not_found"}`.

Respostas sempre `Content-Type: application/json`; sem campos extras além dos do contrato.

## Concorrência (R07)
Herda o lock de F03. Prova HTTP: `scripts/burst.sh <eventId> [n=30]` (reproduz o passo 15 do brief) e teste `partner.concurrency.test.ts` que dispara 30 requisições supertest simultâneas contra um servidor real (`app.listen(0)`) em 2 rodadas com eventos novos.

## Testes (`app/test/partner.test.ts`)
401 nas 3 rotas (sem header, chave errada); listagem só published com `availableSeats` correto (após compras pendentes/confirmadas/recusadas); 202 + formato; ordem 422→404→409 (ex.: corpo inválido em evento inexistente → 422; evento draft → 404; esgotado → 409); ticket da vitrine consultável; 404 ticket; concorrência HTTP.
