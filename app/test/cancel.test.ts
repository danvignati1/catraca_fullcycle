// F06 — Cancelamento de evento (AC-F06-1..4, XF-09, XF-10).
import { beforeEach, describe, expect, it } from 'vitest';
import { cancel } from '../src/cancel/cancelService';
import { processDueAttempts } from '../src/sales/gatewayWorker';
import { purchase } from '../src/sales/purchaseService';
import {
  buyConfirmedTicket,
  buyTicket,
  CARDS,
  createEventRow,
  createPublishedEvent,
  getUser,
  pool,
  resetDb,
  settlePayments,
  ticketCounts,
  ticketRow,
} from './helpers';

beforeEach(resetDb);

async function eventStatus(id: string): Promise<{ status: string; cancelled_at: Date | null }> {
  const { rows } = await pool.query('SELECT status, cancelled_at FROM events WHERE id = $1', [id]);
  return rows[0];
}

describe('cancelService.cancel', () => {
  it('evento publicado: cancelled; confirmed → refunded; pending → cancelled; outros intactos', async () => {
    const orgA = (await getUser('orgA')).id;
    const ev = await createPublishedEvent({ capacity: 5 });
    const confirmed = await buyConfirmedTicket(ev.id);
    const pending = await buyTicket(ev.id, { cardNumber: CARDS.approveSlow });
    const declined = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
    await settlePayments([declined.id]);
    expect((await ticketRow(declined.id))!.status).toBe('declined');

    const r = await cancel(orgA, ev.id);
    expect(r).toMatchObject({ ok: true, refunded: 1, cancelled: 1 });

    const e = await eventStatus(ev.id);
    expect(e.status).toBe('cancelled');
    expect(e.cancelled_at).not.toBeNull();
    expect((await ticketRow(confirmed.id))!.status).toBe('refunded');
    expect((await ticketRow(pending.id))!.status).toBe('cancelled');
    expect((await ticketRow(declined.id))!.status).toBe('declined');
  });

  it('rascunho e já cancelado → invalid_state sem alterar', async () => {
    const orgA = (await getUser('orgA')).id;
    const draft = await createEventRow({ status: 'draft' });
    expect(await cancel(orgA, draft.id)).toMatchObject({ ok: false, error: 'invalid_state' });
    expect((await eventStatus(draft.id)).status).toBe('draft');

    const ev = await createPublishedEvent();
    expect((await cancel(orgA, ev.id)).ok).toBe(true);
    const before = await eventStatus(ev.id);
    expect(await cancel(orgA, ev.id)).toMatchObject({
      ok: false,
      error: 'invalid_state',
      message: 'Só é possível cancelar evento publicado',
    });
    expect(await eventStatus(ev.id)).toEqual(before);
  });

  it('outro organizador ou inexistente → not_found; evento continua publicado', async () => {
    const orgB = (await getUser('orgB')).id;
    const ev = await createPublishedEvent();
    expect(await cancel(orgB, ev.id)).toEqual({ ok: false, error: 'not_found' });
    expect(await cancel(orgB, 'evt_naoexiste')).toEqual({ ok: false, error: 'not_found' });
    expect((await eventStatus(ev.id)).status).toBe('published');
  });

  it('XF-10: resposta tardia do gateway (aprovação vencida) não altera o pendente cancelado', async () => {
    const orgA = (await getUser('orgA')).id;
    const ev = await createPublishedEvent();
    const confirmed = await buyConfirmedTicket(ev.id);
    const slow = await buyTicket(ev.id, { cardNumber: CARDS.approveSlow });
    const slowDecline = await buyTicket(ev.id, { cardNumber: CARDS.declineSlow });

    expect((await cancel(orgA, ev.id)).ok).toBe(true);

    // Gateway responde depois do cancelamento: tentativas vencem e o worker as processa.
    await pool.query('UPDATE payment_attempts SET due_at = now() WHERE processed_at IS NULL');
    const r = await processDueAttempts();
    expect(r.processed).toBe(2);
    expect(r.applied).toBe(0);
    expect((await ticketRow(slow.id))!.status).toBe('cancelled');
    expect((await ticketRow(slowDecline.id))!.status).toBe('cancelled');
    expect((await ticketRow(confirmed.id))!.status).toBe('refunded');
    expect(await ticketCounts(ev.id)).toEqual({ refunded: 1, cancelled: 2 });
  });

  it('após cancelar, purchaseService → event_not_available e nenhum ticket novo', async () => {
    const orgA = (await getUser('orgA')).id;
    const ev = await createPublishedEvent();
    expect((await cancel(orgA, ev.id)).ok).toBe(true);
    const r = await purchase({
      eventId: ev.id,
      cardNumber: CARDS.approveFast,
      buyerEmail: 'x@ex.com',
      channel: 'partner',
    });
    expect(r).toEqual({ ok: false, error: 'event_not_available' });
    expect(await ticketCounts(ev.id)).toEqual({});
  });
});
