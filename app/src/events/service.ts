// eventService (F02): criação, edição, publicação e consultas de eventos do organizador.
// `lockEvent` e `occupiedSeats` são reutilizados por F03 (compra), F05 (painel) e F06 (cancelamento).
import type pg from 'pg';
import { pool, withTx } from '../db/pool';
import type { EventStatus } from '../lib/format';
import { newId } from '../lib/ids';
import { validateEventInput, type EventFormValues } from './validation';

export type EventRow = {
  id: string;
  organizer_id: string;
  name: string;
  venue: string;
  starts_at: Date;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
  cancelled_at: Date | null;
};

/** Pool ou client de transação. */
export type Queryable = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>;

export const EVENT_SERVICE_MESSAGES = {
  cancelledEdit: 'Evento cancelado não pode ser editado',
  publishNotDraft: 'Só é possível publicar evento em rascunho',
  capacityBelowOccupied: (n: number) => `A lotação não pode ser menor que as vagas ocupadas (${n})`,
} as const;

/**
 * `SELECT * FROM events WHERE id=$1 [AND organizer_id=$2] FOR UPDATE` — use DENTRO de uma transação
 * (`withTx`). Serializa toda operação que depende de lotação/status do evento (compra, edição,
 * publicação, cancelamento). Retorna null se não existir (ou não for do organizador informado).
 */
export async function lockEvent(
  client: pg.PoolClient,
  eventId: string,
  organizerId?: string,
): Promise<EventRow | null> {
  const { rows } =
    organizerId === undefined
      ? await client.query<EventRow>('SELECT * FROM events WHERE id = $1 FOR UPDATE', [eventId])
      : await client.query<EventRow>('SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE', [
          eventId,
          organizerId,
        ]);
  return rows[0] ?? null;
}

/** Vagas ocupadas = ingressos `pending` + `confirmed` do evento (R03/R05). */
export async function occupiedSeats(eventId: string, client: Queryable = pool): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0].n;
}

/** Evento do organizador ou null (inexistente OU de outro organizador — nunca diferencie, R13). */
export async function getOwned(orgId: string, eventId: string): Promise<EventRow | null> {
  const { rows } = await pool.query<EventRow>('SELECT * FROM events WHERE id = $1 AND organizer_id = $2', [
    eventId,
    orgId,
  ]);
  return rows[0] ?? null;
}

/** Eventos do organizador, por data de início. */
export async function listByOrganizer(orgId: string): Promise<EventRow[]> {
  const { rows } = await pool.query<EventRow>(
    'SELECT * FROM events WHERE organizer_id = $1 ORDER BY starts_at, created_at',
    [orgId],
  );
  return rows;
}

export type CreateResult = { ok: true; event: EventRow } | { ok: false; errors: string[]; values: EventFormValues };

/** Valida (R01) e cria o evento sempre como `draft` (R02). */
export async function create(orgId: string, body: unknown): Promise<CreateResult> {
  const v = validateEventInput(body);
  if (!v.ok) return v;
  const { name, venue, startsAt, capacity, priceCents } = v.value;
  const { rows } = await pool.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft') RETURNING *`,
    [newId('evt'), orgId, name, venue, startsAt, capacity, priceCents],
  );
  return { ok: true, event: rows[0] };
}

export type UpdateResult =
  | { ok: true; event: EventRow }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'cancelled'; message: string }
  | { ok: false; error: 'invalid'; errors: string[]; values: EventFormValues };

/**
 * Edita nome, data, local, lotação e preço (R01, R03). Sob lock do evento: nova lotação ≥ ocupadas.
 * Preço novo só altera `events.price_cents` (ingressos guardam o próprio preço).
 */
export async function update(orgId: string, eventId: string, body: unknown): Promise<UpdateResult> {
  const v = validateEventInput(body);
  return withTx(async (client) => {
    const event = await lockEvent(client, eventId, orgId);
    if (!event) return { ok: false, error: 'not_found' } as const;
    if (event.status === 'cancelled') {
      return { ok: false, error: 'cancelled', message: EVENT_SERVICE_MESSAGES.cancelledEdit } as const;
    }
    if (!v.ok) return { ok: false, error: 'invalid', errors: v.errors, values: v.values } as const;
    const occupied = await occupiedSeats(eventId, client);
    if (v.value.capacity < occupied) {
      return {
        ok: false,
        error: 'invalid',
        errors: [EVENT_SERVICE_MESSAGES.capacityBelowOccupied(occupied)],
        values: v.values,
      } as const;
    }
    const { name, venue, startsAt, capacity, priceCents } = v.value;
    const { rows } = await client.query<EventRow>(
      `UPDATE events SET name = $2, venue = $3, starts_at = $4, capacity = $5, price_cents = $6, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [eventId, name, venue, startsAt, capacity, priceCents],
    );
    return { ok: true, event: rows[0] } as const;
  });
}

export type PublishResult =
  | { ok: true; event: EventRow }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'invalid_state'; message: string; event: EventRow };

/** `draft → published` (R02). Qualquer outro status → invalid_state, sem alterar. */
export async function publish(orgId: string, eventId: string): Promise<PublishResult> {
  return withTx(async (client) => {
    const event = await lockEvent(client, eventId, orgId);
    if (!event) return { ok: false, error: 'not_found' } as const;
    if (event.status !== 'draft') {
      return { ok: false, error: 'invalid_state', message: EVENT_SERVICE_MESSAGES.publishNotDraft, event } as const;
    }
    const { rows } = await client.query<EventRow>(
      `UPDATE events SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
      [eventId],
    );
    return { ok: true, event: rows[0] } as const;
  });
}

export const eventService = { create, update, publish, listByOrganizer, getOwned, occupiedSeats, lockEvent };
