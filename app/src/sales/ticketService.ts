// Consultas de ingressos (F03). `getById`/`toApi` são usados pela API de parceiros (F04).
import { pool } from '../db/pool';
import type { TicketStatus } from '../lib/format';

export type TicketChannel = 'web' | 'partner';

export type TicketRow = {
  id: string;
  event_id: string;
  user_id: string | null;
  buyer_email: string;
  code: string;
  status: TicketStatus;
  price_cents: number;
  channel: TicketChannel;
  card_last4: string | null;
  checked_in_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

/** Ingresso de "Meus ingressos": com nome e data do evento. */
export type UserTicket = TicketRow & { event_name: string; event_starts_at: Date };

/** Formato da API de parceiros (contrato fixo do brief). */
export type TicketApi = { ticketId: string; code: string; eventId: string; status: TicketStatus; checkedIn: boolean };

/** Ingresso por id (qualquer canal) ou null. */
export async function getById(id: string): Promise<TicketRow | null> {
  const { rows } = await pool.query<TicketRow>('SELECT * FROM tickets WHERE id = $1', [id]);
  return rows[0] ?? null;
}

/** Ingressos do usuário, mais recentes primeiro, com nome/data do evento. */
export async function listByUser(userId: string): Promise<UserTicket[]> {
  const { rows } = await pool.query<UserTicket>(
    `SELECT t.*, e.name AS event_name, e.starts_at AS event_starts_at
       FROM tickets t JOIN events e ON e.id = t.event_id
      WHERE t.user_id = $1
      ORDER BY t.created_at DESC, t.id DESC`,
    [userId],
  );
  return rows;
}

/** `{ticketId, code, eventId, status, checkedIn}` — sem campos extras. */
export function toApi(ticket: TicketRow): TicketApi {
  return {
    ticketId: ticket.id,
    code: ticket.code,
    eventId: ticket.event_id,
    status: ticket.status,
    checkedIn: ticket.checked_in_at !== null,
  };
}

export const ticketService = { getById, listByUser, toApi };
