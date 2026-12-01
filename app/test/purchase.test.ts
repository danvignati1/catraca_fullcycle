// F03 — purchaseService.purchase (R03, R05–R07, AC-F03-3/6/8) e availability (R05, R02).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../src/db/pool';
import { availableSeats, getOnSale, listOnSale } from '../src/sales/availability';
import { purchase } from '../src/sales/purchaseService';
import { getById, listByUser, toApi } from '../src/sales/ticketService';
import * as ids from '../src/lib/ids';
import {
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

async function countTickets(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets');
  return rows[0].n;
}

const base = { buyerEmail: 'c@ex.com', cardNumber: CARDS.approveFast, channel: 'partner' as const };

describe('purchase — validação antes do banco', () => {
  it.each([
    ['cartão curto', { cardNumber: '123' }],
    ['cartão 17 dígitos', { cardNumber: '40000000000000011' }],
    ['cartão com letras', { cardNumber: '400000000000000a' }],
    ['cartão com espaços', { cardNumber: '4000 0000 0000 0001' }],
    ['e-mail inválido', { buyerEmail: 'nao-e-email' }],
    ['e-mail vazio', { buyerEmail: '' }],
  ])('%s → invalid_request sem tocar no banco', async (_n, o) => {
    const spy = vi.spyOn(db, 'withTx');
    const r = await purchase({ ...base, eventId: 'evt_inexistente', ...o });
    expect(r).toEqual({ ok: false, error: 'invalid_request' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(await countTickets()).toBe(0);
  });

  it('invalid_request vem antes de event_not_available e sold_out', async () => {
    const ev = await createPublishedEvent({ capacity: 1 });
    await buyTicket(ev.id);
    expect(await purchase({ ...base, eventId: 'evt_naoexiste', cardNumber: '1' })).toEqual({
      ok: false,
      error: 'invalid_request',
    });
    expect(await purchase({ ...base, eventId: ev.id, cardNumber: '1' })).toEqual({ ok: false, error: 'invalid_request' });
  });
});

describe('purchase — disponibilidade do evento', () => {
  it('inexistente, rascunho e cancelado → event_not_available', async () => {
    const draft = await createEventRow({ status: 'draft' });
    const cancelled = await createEventRow({ status: 'cancelled' });
    for (const eventId of ['evt_naoexiste0', draft.id, cancelled.id]) {
      expect(await purchase({ ...base, eventId })).toEqual({ ok: false, error: 'event_not_available' });
    }
    expect(await countTickets()).toBe(0);
  });

  it('sold_out quando pendentes + confirmados = lotação, sem criar ticket', async () => {
    const ev = await createPublishedEvent({ capacity: 2 });
    await buyTicket(ev.id); // pendente
    const t2 = await buyTicket(ev.id);
    await settlePayments([t2.id]); // confirmado
    expect(await purchase({ ...base, eventId: ev.id })).toEqual({ ok: false, error: 'sold_out' });
    expect(await countTickets()).toBe(2);
  });

  it('pendente ocupa vaga; recusa libera (AC-F03-3)', async () => {
    const ev = await createPublishedEvent({ capacity: 1 });
    const t = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
    expect(await purchase({ ...base, eventId: ev.id })).toEqual({ ok: false, error: 'sold_out' });
    expect((await getOnSale(ev.id))!.availableSeats).toBe(0);
    await settlePayments([t.id]);
    expect((await ticketRow(t.id))!.status).toBe('declined');
    expect((await getOnSale(ev.id))!.availableSeats).toBe(1);
    const again = await purchase({ ...base, eventId: ev.id });
    expect(again.ok).toBe(true);
  });
});

describe('purchase — ticket criado', () => {
  it('pending, preço vigente, código 8 chars, last4, canal, usuário e payment_attempt', async () => {
    const ev = await createPublishedEvent({ priceCents: 12345 });
    const user = await getUser('participant');
    const before = Date.now();
    const r = await purchase({
      eventId: ev.id,
      buyerEmail: ' Participante@Catraca.dev ',
      cardNumber: CARDS.approveSlow,
      channel: 'web',
      userId: user.id,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.ticket;
    expect(t).toMatchObject({
      event_id: ev.id,
      user_id: user.id,
      buyer_email: 'participante@catraca.dev',
      status: 'pending',
      price_cents: 12345,
      channel: 'web',
      card_last4: '0003',
      checked_in_at: null,
    });
    expect(t.id).toMatch(/^tkt_[a-z0-9]{10}$/);
    expect(t.code).toMatch(/^[A-Z0-9]{8}$/);
    const { rows } = await pool.query('SELECT * FROM payment_attempts WHERE ticket_id = $1', [t.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe('approved');
    expect(rows[0].processed_at).toBeNull();
    // GATEWAY_TIME_SCALE dos testes (0.01) → 300–400 ms para `…0003`
    const delta = new Date(rows[0].due_at).getTime() - before;
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThan(40000);
  });

  it('canal partner sem usuário', async () => {
    const ev = await createPublishedEvent();
    const t = await buyTicket(ev.id);
    expect(t.user_id).toBeNull();
    expect(t.channel).toBe('partner');
  });

  it('preço novo do evento vale só para compras posteriores (R03)', async () => {
    const ev = await createPublishedEvent({ priceCents: 10000 });
    const old = await buyTicket(ev.id);
    await pool.query('UPDATE events SET price_cents = 15000 WHERE id = $1', [ev.id]);
    const neu = await buyTicket(ev.id);
    expect((await ticketRow(old.id))!.price_cents).toBe(10000);
    expect(neu.price_cents).toBe(15000);
  });

  it('códigos únicos em muitas compras', async () => {
    const ev = await createPublishedEvent({ capacity: 60 });
    for (let i = 0; i < 60; i++) await buyTicket(ev.id);
    const { rows } = await pool.query<{ ok: boolean }>('SELECT count(DISTINCT code) = count(*) AS ok FROM tickets');
    expect(rows[0].ok).toBe(true);
  });

  it('colisão de código → retry com outro código, na mesma transação', async () => {
    const ev = await createPublishedEvent({ capacity: 3 });
    const first = await buyTicket(ev.id);
    const spy = vi.spyOn(ids, 'newTicketCode');
    spy.mockReturnValueOnce(first.code).mockReturnValueOnce(first.code);
    const second = await buyTicket(ev.id);
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(3);
    spy.mockRestore();
    expect(second.code).not.toBe(first.code);
    expect(await ticketCounts(ev.id)).toEqual({ pending: 2 });
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM payment_attempts');
    expect(rows[0].n).toBe(2);
  });
});

describe('availability (R02, R05)', () => {
  it('availableSeats: capacity − ocupadas, mínimo 0, cancelado → 0', () => {
    expect(availableSeats({ status: 'published', capacity: 5 }, 2)).toBe(3);
    expect(availableSeats({ status: 'published', capacity: 5 }, 7)).toBe(0);
    expect(availableSeats({ status: 'cancelled', capacity: 5 }, 0)).toBe(0);
  });

  it('listOnSale: só published, por starts_at, com occupied/availableSeats contando pending+confirmed', async () => {
    const later = await createPublishedEvent({ name: 'Depois', startsAt: new Date(Date.now() + 40 * 864e5), capacity: 4 });
    const sooner = await createPublishedEvent({ name: 'Antes', startsAt: new Date(Date.now() + 10 * 864e5), capacity: 3 });
    await createEventRow({ name: 'Rascunho', status: 'draft' });
    await createEventRow({ name: 'Cancelado', status: 'cancelled' });
    const p = await buyTicket(later.id, { cardNumber: CARDS.approveSlow }); // pendente
    const c = await buyTicket(later.id);
    const d = await buyTicket(later.id, { cardNumber: CARDS.declineFast });
    await settlePayments([c.id, d.id]);
    expect((await ticketRow(p.id))!.status).toBe('pending');
    const list = await listOnSale();
    expect(list.map((e) => e.name)).toEqual(['Antes', 'Depois']);
    expect(list[0]).toMatchObject({ id: sooner.id, occupied: 0, availableSeats: 3 });
    expect(list[1]).toMatchObject({ id: later.id, occupied: 2, availableSeats: 2, price_cents: 10000 });
  });

  it('getOnSale: null para inexistente, rascunho e cancelado', async () => {
    const draft = await createEventRow({ status: 'draft' });
    const cancelled = await createEventRow({ status: 'cancelled' });
    const pub = await createPublishedEvent({ capacity: 2 });
    expect(await getOnSale('evt_naoexiste0')).toBeNull();
    expect(await getOnSale(draft.id)).toBeNull();
    expect(await getOnSale(cancelled.id)).toBeNull();
    expect(await getOnSale(pub.id)).toMatchObject({ id: pub.id, occupied: 0, availableSeats: 2 });
  });
});

describe('ticketService', () => {
  it('getById, toApi e listByUser (só do usuário, mais recentes primeiro)', async () => {
    const ev = await createPublishedEvent({ name: 'Show X' });
    const user = await getUser('participant');
    const t1 = await buyTicket(ev.id, { userId: user.id });
    const t2 = await buyTicket(ev.id, { userId: user.id });
    await buyTicket(ev.id); // de outro comprador
    expect(await getById('tkt_naoexiste0')).toBeNull();
    const row = (await getById(t1.id))!;
    expect(toApi(row)).toEqual({ ticketId: t1.id, code: t1.code, eventId: ev.id, status: 'pending', checkedIn: false });
    await pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [t1.id]);
    expect(toApi((await getById(t1.id))!).checkedIn).toBe(true);
    const mine = await listByUser(user.id);
    expect(mine.map((t) => t.id)).toEqual([t2.id, t1.id]);
    expect(mine[0].event_name).toBe('Show X');
  });
});
