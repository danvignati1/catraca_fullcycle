// F03 — R07 / AC-F03-5: compras simultâneas nunca passam da lotação.
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '../src/lib/ids';
import { purchase, type PurchaseResult } from '../src/sales/purchaseService';
import { anonAgent, CARDS, createPublishedEvent, login, pool, resetDb, ticketCounts, type Agent } from './helpers';

beforeEach(resetDb);

const ROUNDS = 5;
const CALLS = 30;
const CAPACITY = 5;

async function occupied(eventId: string): Promise<number> {
  const c = await ticketCounts(eventId);
  return (c.pending ?? 0) + (c.confirmed ?? 0);
}

describe('AC-F03-5 (R07) — 30 purchase simultâneos em lotação 5', () => {
  it(`${ROUNDS} rodadas, evento novo cada: exatamente ${CAPACITY} ok / ${CALLS - CAPACITY} sold_out`, async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const ev = await createPublishedEvent({ name: `Rodada ${round}`, capacity: CAPACITY });
      const results: PurchaseResult[] = await Promise.all(
        Array.from({ length: CALLS }, (_, i) =>
          purchase({
            eventId: ev.id,
            buyerEmail: `r${round}c${i}@ex.com`,
            cardNumber: i % 2 ? CARDS.approveFast : CARDS.approveSlow,
            channel: 'partner',
          }),
        ),
      );
      const ok = results.filter((r) => r.ok).length;
      const soldOut = results.filter((r) => !r.ok && r.error === 'sold_out').length;
      expect({ round, ok, soldOut }).toEqual({ round, ok: CAPACITY, soldOut: CALLS - CAPACITY });
      expect(await occupied(ev.id)).toBe(CAPACITY);
      const { rows } = await pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM payment_attempts a JOIN tickets t ON t.id = a.ticket_id WHERE t.event_id = $1',
        [ev.id],
      );
      expect(rows[0].n).toBe(CAPACITY);
    }
  });
});

describe('R07 — 30 POSTs web concorrentes de 30 participantes', () => {
  it('lotação 5: 5 × 302 → /my/tickets e 25 × 409 com "Ingressos esgotados"', async () => {
    const hash = await bcrypt.hash('segredo1', 4);
    const agents: Agent[] = [];
    for (let i = 0; i < CALLS; i++) {
      const email = `web${i}.${Date.now().toString(36)}@ex.com`;
      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')`,
        [newId('usr'), `Web ${i}`, email, hash],
      );
      const agent = anonAgent();
      await login(agent, email, 'segredo1');
      agents.push(agent);
    }
    const ev = await createPublishedEvent({ capacity: CAPACITY });
    const responses = await Promise.all(
      agents.map((a) => a.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.approveFast })),
    );
    const created = responses.filter((r) => r.status === 302 && r.headers.location === '/my/tickets');
    const conflicts = responses.filter((r) => r.status === 409 && r.text.includes('Ingressos esgotados'));
    expect({ created: created.length, conflicts: conflicts.length }).toEqual({ created: CAPACITY, conflicts: CALLS - CAPACITY });
    expect(await occupied(ev.id)).toBe(CAPACITY);
    const { rows } = await pool.query<{ n: number }>(
      'SELECT count(DISTINCT user_id)::int AS n FROM tickets WHERE event_id = $1',
      [ev.id],
    );
    expect(rows[0].n).toBe(CAPACITY);
  });
});
