// F03 — worker do gateway (R08, base de R11; AC-F03-3, AC-F03-7).
import { beforeEach, describe, expect, it } from 'vitest';
import { processDueAttempts } from '../src/sales/gatewayWorker';
import { buyTicket, CARDS, createPublishedEvent, pool, resetDb, settlePayments, ticketRow } from './helpers';

beforeEach(resetDb);

async function attempt(ticketId: string) {
  const { rows } = await pool.query('SELECT * FROM payment_attempts WHERE ticket_id = $1', [ticketId]);
  return rows[0];
}

async function makeDue(ticketId: string) {
  await pool.query(`UPDATE payment_attempts SET due_at = now() - interval '1 second' WHERE ticket_id = $1`, [ticketId]);
}

describe('processDueAttempts', () => {
  it('aprovado → confirmed; recusado → declined; outro final → declined', async () => {
    const ev = await createPublishedEvent({ capacity: 10 });
    const a = await buyTicket(ev.id, { cardNumber: CARDS.approveFast });
    const d = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
    const s = await buyTicket(ev.id, { cardNumber: CARDS.approveSlow });
    const ds = await buyTicket(ev.id, { cardNumber: CARDS.declineSlow });
    const o = await buyTicket(ev.id, { cardNumber: CARDS.other });
    for (const t of [a, d, s, ds, o]) await makeDue(t.id);
    const r = await processDueAttempts();
    expect(r).toEqual({ processed: 5, applied: 5 });
    expect((await ticketRow(a.id))!.status).toBe('confirmed');
    expect((await ticketRow(d.id))!.status).toBe('declined');
    expect((await ticketRow(s.id))!.status).toBe('confirmed');
    expect((await ticketRow(ds.id))!.status).toBe('declined');
    expect((await ticketRow(o.id))!.status).toBe('declined');
    expect((await attempt(a.id)).processed_at).not.toBeNull();
  });

  it('não processa tentativa ainda não vencida', async () => {
    const ev = await createPublishedEvent();
    const t = await buyTicket(ev.id, { cardNumber: CARDS.approveSlow });
    await pool.query(`UPDATE payment_attempts SET due_at = now() + interval '1 hour' WHERE ticket_id = $1`, [t.id]);
    expect(await processDueAttempts()).toEqual({ processed: 0, applied: 0 });
    expect((await ticketRow(t.id))!.status).toBe('pending');
    expect((await attempt(t.id)).processed_at).toBeNull();
  });

  it.each(['cancelled', 'refunded'])('ticket %s não muda quando a resposta chega (AC-F03-7)', async (status) => {
    const ev = await createPublishedEvent();
    const t = await buyTicket(ev.id, { cardNumber: CARDS.approveSlow });
    await pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [t.id, status]);
    await makeDue(t.id);
    expect(await processDueAttempts()).toEqual({ processed: 1, applied: 0 });
    expect((await ticketRow(t.id))!.status).toBe(status);
    expect((await attempt(t.id)).processed_at).not.toBeNull();
  });

  it('tentativa já processada não é reaplicada', async () => {
    const ev = await createPublishedEvent();
    const t = await buyTicket(ev.id);
    await settlePayments([t.id]);
    await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [t.id]);
    expect(await processDueAttempts()).toEqual({ processed: 0, applied: 0 });
    expect((await ticketRow(t.id))!.status).toBe('refunded');
  });

  it('respeita o limite e processa em ordem de due_at', async () => {
    const ev = await createPublishedEvent({ capacity: 5 });
    const ts = [];
    for (let i = 0; i < 5; i++) ts.push(await buyTicket(ev.id));
    for (let i = 0; i < 5; i++) {
      await pool.query(`UPDATE payment_attempts SET due_at = now() - make_interval(secs => $2) WHERE ticket_id = $1`, [
        ts[i].id,
        10 - i,
      ]);
    }
    expect(await processDueAttempts(2)).toEqual({ processed: 2, applied: 2 });
    expect((await ticketRow(ts[0].id))!.status).toBe('confirmed');
    expect((await ticketRow(ts[1].id))!.status).toBe('confirmed');
    expect((await ticketRow(ts[2].id))!.status).toBe('pending');
    expect(await processDueAttempts()).toEqual({ processed: 3, applied: 3 });
  });

  it('workers concorrentes (SKIP LOCKED) processam cada tentativa uma única vez', async () => {
    const ev = await createPublishedEvent({ capacity: 40 });
    for (let i = 0; i < 40; i++) await buyTicket(ev.id, { cardNumber: i % 2 ? CARDS.approveFast : CARDS.declineFast });
    await pool.query('UPDATE payment_attempts SET due_at = now()');
    const results = await Promise.all(Array.from({ length: 4 }, () => processDueAttempts(50)));
    expect(results.reduce((s, r) => s + r.processed, 0)).toBe(40);
    expect(results.reduce((s, r) => s + r.applied, 0)).toBe(40);
  });

  it('com GATEWAY_TIME_SCALE pequeno, a resposta vence sozinha (sem antecipar due_at)', async () => {
    const ev = await createPublishedEvent();
    const t = await buyTicket(ev.id, { cardNumber: CARDS.approveFast }); // 20–45 ms em scale 0.01
    const deadline = Date.now() + 5000;
    while ((await ticketRow(t.id))!.status === 'pending' && Date.now() < deadline) {
      await processDueAttempts();
      await new Promise((r) => setTimeout(r, 20));
    }
    expect((await ticketRow(t.id))!.status).toBe('confirmed');
  });
});
