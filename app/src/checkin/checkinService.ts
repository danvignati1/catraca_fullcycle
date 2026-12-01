// Check-in na entrada (F05, R10). A primeira condição verdadeira define a mensagem.
import { withTx } from '../db/pool';
import type { EventRow } from '../events/service';

export const CHECKIN_MESSAGES = {
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  used: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
} as const;

export type CheckinResult = { ok: boolean; message: string };

/**
 * Valida o código no evento e, se tudo certo, marca `checked_in_at`. O `FOR UPDATE` garante que
 * dois check-ins simultâneos do mesmo código não liberem os dois. A posse do evento (R13) é da rota.
 */
export async function checkIn(event: Pick<EventRow, 'id' | 'status'>, rawCode: unknown): Promise<CheckinResult> {
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!code) return { ok: false, message: CHECKIN_MESSAGES.invalid };
  return withTx(async (client) => {
    const { rows } = await client.query<{ id: string; status: string; checked_in_at: Date | null }>(
      'SELECT id, status, checked_in_at FROM tickets WHERE code = $1 AND event_id = $2 FOR UPDATE',
      [code, event.id],
    );
    const t = rows[0];
    if (!t) return { ok: false, message: CHECKIN_MESSAGES.invalid };
    if (event.status === 'cancelled') return { ok: false, message: CHECKIN_MESSAGES.cancelled };
    if (t.status !== 'confirmed') return { ok: false, message: CHECKIN_MESSAGES.notConfirmed };
    if (t.checked_in_at) return { ok: false, message: CHECKIN_MESSAGES.used };
    await client.query('UPDATE tickets SET checked_in_at = now(), updated_at = now() WHERE id = $1', [t.id]);
    return { ok: true, message: CHECKIN_MESSAGES.ok };
  });
}
