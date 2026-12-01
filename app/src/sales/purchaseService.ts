// Compra de ingresso (F03) — compartilhada pela vitrine (canal web) e pela API de parceiros (F04).
// R05–R07: lock do evento (F02) serializa compras do mesmo evento; contar + inserir sob o lock.
import type pg from 'pg';
import { withTx } from '../db/pool';
import { lockEvent, occupiedSeats } from '../events/service';
import { newId, newTicketCode } from '../lib/ids';
import { isCardNumber, isEmail } from '../lib/validation';
import { decide } from './gateway';
import type { TicketChannel, TicketRow } from './ticketService';

export type PurchaseInput = {
  eventId: string;
  buyerEmail: string;
  cardNumber: string;
  channel: TicketChannel;
  userId?: string;
};

export type PurchaseError = 'invalid_request' | 'event_not_available' | 'sold_out';

export type PurchaseResult = { ok: true; ticket: TicketRow } | { ok: false; error: PurchaseError };

const MAX_CODE_ATTEMPTS = 10;

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

/** Insere o ticket com código único: retry (via SAVEPOINT) se o código/id colidir. */
async function insertTicket(
  client: pg.PoolClient,
  values: { eventId: string; userId: string | null; buyerEmail: string; priceCents: number; channel: TicketChannel; last4: string },
): Promise<TicketRow> {
  for (let attempt = 1; ; attempt++) {
    await client.query('SAVEPOINT ticket_insert');
    try {
      const { rows } = await client.query<TicketRow>(
        `INSERT INTO tickets (id, event_id, user_id, buyer_email, code, status, price_cents, channel, card_last4)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8) RETURNING *`,
        [
          newId('tkt'),
          values.eventId,
          values.userId,
          values.buyerEmail,
          newTicketCode(),
          values.priceCents,
          values.channel,
          values.last4,
        ],
      );
      await client.query('RELEASE SAVEPOINT ticket_insert');
      return rows[0];
    } catch (err) {
      await client.query('ROLLBACK TO SAVEPOINT ticket_insert');
      if (!isUniqueViolation(err) || attempt >= MAX_CODE_ATTEMPTS) throw err;
    }
  }
}

/**
 * Ordem (igual à API de parceiros): 1) e-mail/cartão inválidos → `invalid_request` sem tocar no banco;
 * 2) evento inexistente ou ≠ published → `event_not_available`; 3) sem vaga → `sold_out`;
 * 4) ticket `pending` (preço vigente, código único) + `payment_attempts` com `due_at = now() + delay`.
 * Retorna sem esperar o gateway (R06).
 */
export async function purchase(input: PurchaseInput): Promise<PurchaseResult> {
  const { eventId, buyerEmail, cardNumber, channel, userId } = input ?? ({} as PurchaseInput);
  if (!isEmail(buyerEmail) || !isCardNumber(cardNumber)) return { ok: false, error: 'invalid_request' };
  if (typeof eventId !== 'string' || eventId === '') return { ok: false, error: 'event_not_available' };
  const decision = decide(cardNumber);

  return withTx<PurchaseResult>(async (client) => {
    const event = await lockEvent(client, eventId);
    if (!event || event.status !== 'published') return { ok: false, error: 'event_not_available' };
    const occupied = await occupiedSeats(eventId, client);
    if (occupied >= event.capacity) return { ok: false, error: 'sold_out' };

    const ticket = await insertTicket(client, {
      eventId,
      userId: userId ?? null,
      buyerEmail: buyerEmail.trim().toLowerCase(),
      priceCents: event.price_cents,
      channel,
      last4: cardNumber.slice(-4),
    });
    await client.query(
      `INSERT INTO payment_attempts (ticket_id, outcome, due_at)
       VALUES ($1, $2, now() + make_interval(secs => $3::double precision / 1000))`,
      [ticket.id, decision.outcome, decision.delayMs],
    );
    return { ok: true, ticket };
  });
}

export const purchaseService = { purchase };
