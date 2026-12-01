// F04 — AC-F04-6 (R07): 30 POSTs HTTP simultâneos contra um servidor real (app.listen(0)),
// 2 rodadas, cada uma num evento novo de lotação 5 → exatamente 5 × 202 e 25 × 409.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CARDS, createPublishedEvent, getApp, pool, resetDb, ticketCounts } from './helpers';

const KEY = 'catraca-partner-key';
const ROUNDS = 2;
const CALLS = 30;
const CAPACITY = 5;

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = await new Promise<Server>((resolve) => {
    const s = getApp().listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(resetDb);

describe('AC-F04-6 — rajada HTTP na API de parceiros', () => {
  it(`${ROUNDS} rodadas × ${CALLS} POSTs simultâneos em lotação ${CAPACITY}`, async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const ev = await createPublishedEvent({ name: `Rajada ${round}`, capacity: CAPACITY });
      const responses = await Promise.all(
        Array.from({ length: CALLS }, (_, i) =>
          request(baseUrl)
            .post(`/api/partner/events/${ev.id}/purchases`)
            .set('X-Api-Key', KEY)
            .set('Content-Type', 'application/json')
            .send({ buyerEmail: `carga${i}@example.com`, cardNumber: CARDS.approveFast }),
        ),
      );
      const codes: Record<number, number> = {};
      for (const r of responses) codes[r.status] = (codes[r.status] ?? 0) + 1;
      expect({ round, codes }).toEqual({ round, codes: { 202: CAPACITY, 409: CALLS - CAPACITY } });
      for (const r of responses) {
        if (r.status === 202) expect(r.body.status).toBe('pending');
        else expect(r.text).toBe('{"error":"sold_out"}');
      }
      expect(new Set(responses.filter((r) => r.status === 202).map((r) => r.body.ticketId)).size).toBe(CAPACITY);
      expect(await ticketCounts(ev.id)).toEqual({ pending: CAPACITY });
      const { rows } = await pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM payment_attempts a JOIN tickets t ON t.id = a.ticket_id WHERE t.event_id = $1',
        [ev.id],
      );
      expect(rows[0].n).toBe(CAPACITY);
    }
  });
});
