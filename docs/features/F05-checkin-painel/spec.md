# Spec F05 — Check-in & painel

PRD: AC-F05-1..3; XF-07 (de F02), XF-08 (de F03) como consumidora. Regras: R03, R04, R05, R10, R12, R13. Base: [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Módulo `app/src/checkin/`

### `panelService.stats(eventId)` — R12
Uma query agregada sobre `tickets` do evento:
- `confirmed` = count `status='confirmed'` (inclui com check-in)
- `pending` = count `status='pending'`
- `checkins` = count `status='confirmed' AND checked_in_at IS NOT NULL`
- `refunded` = count `status='refunded'`
- `revenueCents` = `COALESCE(SUM(price_cents) FILTER (WHERE status='confirmed'), 0)` — usa o preço gravado em cada ingresso (R03)
- `availableSeats` = `availableSeats(event, pending + confirmed)` de F03 (0 se cancelado, R05)

### `checkinService.checkIn(event, rawCode)` — R10
Normaliza `code = trim().toUpperCase()`. Em transação, `SELECT … FROM tickets WHERE code=$1 AND event_id=$2 FOR UPDATE`. Primeira condição verdadeira:
1. não achou (inexistente **ou** de outro evento) → `Ingresso inválido para este evento`
2. `event.status === 'cancelled'` → `Evento cancelado`
3. `status !== 'confirmed'` → `Ingresso não confirmado`
4. `checked_in_at IS NOT NULL` → `Ingresso já utilizado`
5. senão `UPDATE tickets SET checked_in_at = now()` → `Entrada liberada`

Retorna `{ ok: boolean, message }`. O `FOR UPDATE` evita dois check-ins simultâneos do mesmo código liberarem os dois.

## UI (seções da página de gestão de F02)
Registradas em `checkin/sections.ts` via `registerManagementSection`:
- **painel** (order 10, `views/org/sections/panel.ejs`): lista `<dl>` com rótulos exatos `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (`formatBRL`, ex. `R$ 350,00`), `Estornados`; cada valor em elemento com `data-stat="confirmed|pending|checkins|available|revenue|refunded"`.
- **checkin** (order 20, `views/org/sections/checkin.ejs`): formulário `POST /org/events/:id/checkin` com campo `code` e botão "Validar". Resultado exibido em `<p class="checkin-result" data-ok="true|false">MENSAGEM</p>`. Em evento cancelado o formulário continua disponível (a regra 2 se encarrega da mensagem).

## Rota
`POST /org/events/:id/checkin` (`requireRole('organizer')` + `loadOwnedEvent` de F02 → 404 para evento alheio, R13): executa `checkIn` e responde **200** re-renderizando a página de gestão (`renderManagementPage`) com a mensagem na seção de check-in e o painel já atualizado. Linha em `routes.ts`.

## Testes (`app/test/checkin.test.ts`, `panel.test.ts`)
Cada mensagem de R10, incluindo precedência (código de outro evento em evento cancelado → inválido; pendente em evento cancelado → `Evento cancelado`; confirmado já usado → `Ingresso já utilizado`); minúsculas aceitas; 404 para outro organizador; painel com mix de status, receita com preços diferentes, check-ins, vagas 0 em cancelado.
