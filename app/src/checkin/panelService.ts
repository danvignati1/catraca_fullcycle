// Painel do evento (F05, R12): números agregados dos ingressos, exibidos na página de gestão.
import { pool } from '../db/pool';
import type { EventRow } from '../events/service';
import { availableSeats } from '../sales/availability';

export type PanelStats = {
  /** Ingressos `confirmed` (inclui os que já fizeram check-in). */
  confirmed: number;
  pending: number;
  /** Confirmados com check-in. */
  checkins: number;
  refunded: number;
  /** Soma do `price_cents` gravado em cada ingresso confirmado (R03). */
  revenueCents: number;
  /** R05: `capacity − (pending + confirmed)`, 0 se cancelado. */
  availableSeats: number;
};

/**
 * Estatísticas do evento numa única query agregada sobre `tickets` (o evento entra no mesmo SELECT
 * para calcular as vagas). Evento inexistente → null. A posse (R13) é verificada pela rota.
 */
export async function stats(eventId: string): Promise<PanelStats | null> {
  const { rows } = await pool.query<Omit<PanelStats, 'availableSeats'> & Pick<EventRow, 'status' | 'capacity'>>(
    `SELECT e.status, e.capacity,
            count(t.id) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
            count(t.id) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int AS checkins,
            count(t.id) FILTER (WHERE t.status = 'refunded')::int AS refunded,
            COALESCE(SUM(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0)::int AS "revenueCents"
       FROM events e
       LEFT JOIN tickets t ON t.event_id = e.id
      WHERE e.id = $1
      GROUP BY e.id`,
    [eventId],
  );
  const r = rows[0];
  if (!r) return null;
  const { status, capacity, ...counts } = r;
  return { ...counts, availableSeats: availableSeats({ status, capacity }, counts.pending + counts.confirmed) };
}
