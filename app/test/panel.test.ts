// F05 — painel do evento (AC-F05-2, R12, R05; XF-08).
import { beforeEach, describe, expect, it } from 'vitest';
import { stats } from '../src/checkin/panelService';
import { buyConfirmedTicket, buyTicket, CARDS, createEventRow, pool, resetDb, settlePayments } from './helpers';

beforeEach(resetDb);

describe('panelService.stats', () => {
  it('evento sem ingressos: tudo zero e vagas = lotação', async () => {
    const ev = await createEventRow({ capacity: 4 });
    expect(await stats(ev.id)).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      refunded: 0,
      revenueCents: 0,
      availableSeats: 4,
    });
  });

  it('mix de status, check-ins e receita com preços diferentes (preço gravado na compra)', async () => {
    const ev = await createEventRow({ capacity: 10, priceCents: 10000 });
    const c1 = await buyConfirmedTicket(ev.id);
    await pool.query('UPDATE events SET price_cents = 15000 WHERE id = $1', [ev.id]);
    await buyConfirmedTicket(ev.id);
    await buyConfirmedTicket(ev.id);
    await buyTicket(ev.id, { cardNumber: CARDS.declineSlow }); // fica pendente
    const d = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
    await settlePayments([d.id]); // declined
    await pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [c1.id]);

    const s = await stats(ev.id);
    expect(s).toEqual({
      confirmed: 3,
      pending: 1,
      checkins: 1,
      refunded: 0,
      revenueCents: 40000,
      availableSeats: 6,
    });
  });

  it('evento cancelado: vagas 0, estornados contados, receita só de confirmados', async () => {
    const ev = await createEventRow({ capacity: 5 });
    const a = await buyConfirmedTicket(ev.id);
    const b = await buyTicket(ev.id, { cardNumber: CARDS.declineSlow });
    await pool.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [a.id]);
    await pool.query("UPDATE tickets SET status = 'cancelled' WHERE id = $1", [b.id]);
    await pool.query("UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1", [ev.id]);

    const s = await stats(ev.id);
    expect(s).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      refunded: 1,
      revenueCents: 0,
      availableSeats: 0,
    });
  });

  it('evento inexistente → null', async () => {
    expect(await stats('evt_inexistent')).toBeNull();
  });

  it('não mistura ingressos de outros eventos', async () => {
    const ev = await createEventRow({ capacity: 3 });
    const other = await createEventRow({ capacity: 3, organizer: 'orgB' });
    await buyConfirmedTicket(other.id);
    await buyConfirmedTicket(ev.id);
    const s = await stats(ev.id);
    expect(s?.confirmed).toBe(1);
    expect(s?.revenueCents).toBe(10000);
    expect(s?.availableSeats).toBe(2);
  });
});
