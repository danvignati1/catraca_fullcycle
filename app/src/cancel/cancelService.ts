// cancelService (F06): cancelamento de evento publicado (R11), numa única transação sob o lock do evento.
// Como compras (F03) pegam o mesmo lock, nenhuma compra entra "no meio"; depois do COMMIT o
// purchaseService vê `cancelled` → `event_not_available`. O worker de F03 só altera `pending`, então
// resposta tardia do gateway não muda `cancelled`/`refunded`.
import { withTx } from '../db/pool';
import { lockEvent, type EventRow } from '../events/service';

export const CANCEL_MESSAGES = {
  notPublished: 'Só é possível cancelar evento publicado',
  success: (refunded: number, cancelled: number) =>
    `Evento cancelado. ${refunded} ingressos estornados e ${cancelled} cancelados.`,
} as const;

export type CancelResult =
  | { ok: true; event: EventRow; refunded: number; cancelled: number }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'invalid_state'; message: string; event: EventRow };

/**
 * `published → cancelled`; ingressos `confirmed → refunded` e `pending → cancelled`, tudo na mesma
 * transação (antes da resposta HTTP). Evento inexistente ou de outro organizador → `not_found`;
 * status ≠ `published` → `invalid_state` sem alterar nada.
 */
export async function cancel(orgId: string, eventId: string): Promise<CancelResult> {
  return withTx(async (client) => {
    const event = await lockEvent(client, eventId, orgId);
    if (!event) return { ok: false, error: 'not_found' } as const;
    if (event.status !== 'published') {
      return { ok: false, error: 'invalid_state', message: CANCEL_MESSAGES.notPublished, event } as const;
    }
    const { rows } = await client.query<EventRow>(
      `UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
      [eventId],
    );
    const refunded = await client.query(
      `UPDATE tickets SET status = 'refunded', updated_at = now() WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId],
    );
    const cancelled = await client.query(
      `UPDATE tickets SET status = 'cancelled', updated_at = now() WHERE event_id = $1 AND status = 'pending'`,
      [eventId],
    );
    return {
      ok: true,
      event: rows[0],
      refunded: refunded.rowCount ?? 0,
      cancelled: cancelled.rowCount ?? 0,
    } as const;
  });
}

export const cancelService = { cancel };
