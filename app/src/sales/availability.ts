// Disponibilidade e eventos à venda (F03, R02/R05). Usado pela vitrine e por F04/F05/F06.
import { pool } from '../db/pool';
import type { EventRow } from '../events/service';

/** Evento à venda com ocupação calculada (`pending + confirmed`). */
export type OnSaleEvent = EventRow & { occupied: number; availableSeats: number };

/** R05: cancelado → 0; senão `max(0, capacity − occupied)`. */
export function availableSeats(event: Pick<EventRow, 'status' | 'capacity'>, occupied: number): number {
  if (event.status === 'cancelled') return 0;
  return Math.max(0, event.capacity - occupied);
}

const ON_SALE_SELECT = `
  SELECT e.*,
         (SELECT count(*)::int FROM tickets t
           WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed')) AS occupied
    FROM events e
   WHERE e.status = 'published'`;

function withSeats(row: EventRow & { occupied: number }): OnSaleEvent {
  return { ...row, availableSeats: availableSeats(row, row.occupied) };
}

/** Eventos `published`, por `starts_at`, cada um com `occupied` e `availableSeats` (R02). */
export async function listOnSale(): Promise<OnSaleEvent[]> {
  const { rows } = await pool.query<EventRow & { occupied: number }>(
    `${ON_SALE_SELECT} ORDER BY e.starts_at, e.created_at, e.id`,
  );
  return rows.map(withSeats);
}

/** Um evento `published` com ocupação, ou null se inexistente, rascunho ou cancelado. */
export async function getOnSale(eventId: string): Promise<OnSaleEvent | null> {
  const { rows } = await pool.query<EventRow & { occupied: number }>(`${ON_SALE_SELECT} AND e.id = $1`, [eventId]);
  return rows[0] ? withSeats(rows[0]) : null;
}
