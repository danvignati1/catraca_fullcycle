// F04 — API de parceiros (AC-F04-1..6, XF-03, XF-05, XF-06).
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { toLocalInputValue } from '../src/lib/format';
import { isValidPartnerKey, partnerAuth } from '../src/partner/auth';
import {
  agentFor,
  buyTicket,
  CARDS,
  createEventRow,
  createPublishedEvent,
  createUserViaSignup,
  getApp,
  pool,
  resetDb,
  settlePayments,
  ticketCounts,
} from './helpers';

describe('partnerAuth (AC-F04-5)', () => {
  const mini = express();
  mini.use(partnerAuth, (_req, res) => {
    res.json({ ok: true });
  });

  it('chave default documentada é catraca-partner-key (XF-03)', () => {
    expect(config.PARTNER_API_KEY).toBe('catraca-partner-key');
    expect(isValidPartnerKey('catraca-partner-key')).toBe(true);
  });

  it('rejeita ausente, vazia, errada, prefixo e não-string', () => {
    for (const v of [undefined, '', 'errada', 'catraca-partner-ke', 'catraca-partner-key ', 42, ['catraca-partner-key']]) {
      expect(isValidPartnerKey(v)).toBe(false);
    }
  });

  it('sem header → 401 {"error":"unauthorized"}', async () => {
    const res = await request(mini).get('/x');
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('chave errada → 401; chave certa → segue', async () => {
    await request(mini).get('/x').set('X-Api-Key', 'errada').expect(401, { error: 'unauthorized' });
    await request(mini).get('/x').set('X-Api-Key', config.PARTNER_API_KEY).expect(200, { ok: true });
  });
});

// ── Rotas HTTP ───────────────────────────────────────────────────────────────────────────────────

const KEY = 'catraca-partner-key';
const VALID = { buyerEmail: 'parceiro@example.com', cardNumber: CARDS.approveFast };

const api = () => request(getApp());
const listEvents = () => api().get('/api/partner/events').set('X-Api-Key', KEY);
const buy = (eventId: string, body: unknown = VALID) =>
  api().post(`/api/partner/events/${eventId}/purchases`).set('X-Api-Key', KEY).send(body as object);
const getTicket = (id: string) => api().get(`/api/partner/tickets/${id}`).set('X-Api-Key', KEY);

async function seatsOf(eventId: string): Promise<number | undefined> {
  const res = await listEvents().expect(200);
  return (res.body as Array<{ id: string; availableSeats: number }>).find((e) => e.id === eventId)?.availableSeats;
}

describe('API de parceiros — rotas', () => {
  beforeEach(resetDb);

  describe('AC-F04-5 — 401 antes de qualquer validação', () => {
    const calls: Array<[string, (k?: string) => request.Test]> = [
      ['GET /events', (k) => withKey(api().get('/api/partner/events'), k)],
      ['POST /events/x/purchases', (k) => withKey(api().post('/api/partner/events/x/purchases'), k).send(VALID)],
      ['POST /events/x/purchases (corpo inválido)', (k) => withKey(api().post('/api/partner/events/x/purchases'), k).send({})],
      [
        'POST /events/x/purchases (JSON malformado)',
        (k) => withKey(api().post('/api/partner/events/x/purchases'), k).set('Content-Type', 'application/json').send('not json'),
      ],
      ['GET /tickets/x', (k) => withKey(api().get('/api/partner/tickets/x'), k)],
      ['GET /rota-inexistente', (k) => withKey(api().get('/api/partner/rota-inexistente'), k)],
    ];
    function withKey(t: request.Test, k?: string): request.Test {
      return k === undefined ? t : t.set('X-Api-Key', k);
    }
    for (const [name, call] of calls) {
      it(`${name}: sem header e com chave errada → 401 {"error":"unauthorized"}`, async () => {
        for (const k of [undefined, 'errada']) {
          const res = await call(k);
          expect(res.status).toBe(401);
          expect(res.headers['content-type']).toMatch(/application\/json/);
          expect(res.text).toBe('{"error":"unauthorized"}');
        }
      });
    }

    it('rota inexistente com chave → 404 JSON', async () => {
      const res = await api().get('/api/partner/nada').set('X-Api-Key', KEY);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('GET /api/partner/events (AC-F04-1, XF-03)', () => {
    it('ambiente sem eventos → 200 []', async () => {
      const res = await listEvents();
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.body).toEqual([]);
    });

    it('só published; formato exato; startsAt com offset -03:00', async () => {
      const startsAt = new Date('2026-12-06T00:00:00Z'); // 05/12/2026 21:00 em São Paulo
      const pub = await createPublishedEvent({ name: 'Show', capacity: 2, priceCents: 10000, startsAt });
      await createEventRow({ name: 'Rascunho', status: 'draft' });
      await createEventRow({ name: 'Cancelado', status: 'cancelled' });
      const res = await listEvents().expect(200);
      expect(res.body).toEqual([
        { id: pub.id, name: 'Show', startsAt: '2026-12-05T21:00:00-03:00', priceCents: 10000, availableSeats: 2 },
      ]);
    });

    it('availableSeats = lotação − pendentes − confirmados (recusado libera)', async () => {
      const ev = await createPublishedEvent({ capacity: 5 });
      await buyTicket(ev.id, { cardNumber: CARDS.approveSlow }); // pending
      const ok = await buyTicket(ev.id, { cardNumber: CARDS.approveFast });
      const no = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
      expect(await seatsOf(ev.id)).toBe(2);
      await settlePayments([ok.id, no.id]);
      expect(await ticketCounts(ev.id)).toEqual({ pending: 1, confirmed: 1, declined: 1 });
      expect(await seatsOf(ev.id)).toBe(3);
    });
  });

  describe('POST /api/partner/events/:id/purchases (AC-F04-2, AC-F04-3)', () => {
    it('válido → 202 {ticketId, code, status:"pending"} sem esperar o gateway', async () => {
      const ev = await createPublishedEvent({ capacity: 2 });
      const t0 = Date.now();
      const res = await buy(ev.id, { buyerEmail: 't2@example.com', cardNumber: CARDS.declineSlow });
      expect(Date.now() - t0).toBeLessThan(1000);
      expect(res.status).toBe(202);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(Object.keys(res.body).sort()).toEqual(['code', 'status', 'ticketId']);
      expect(res.body.status).toBe('pending');
      const { rows } = await pool.query('SELECT * FROM tickets WHERE id = $1', [res.body.ticketId]);
      expect(rows[0]).toMatchObject({ code: res.body.code, channel: 'partner', user_id: null, buyer_email: 't2@example.com' });
      expect(await seatsOf(ev.id)).toBe(1);
    });

    it('422 vem antes de 404: corpo inválido em evento inexistente', async () => {
      const bodies: unknown[] = [
        { buyerEmail: 'x', cardNumber: CARDS.approveFast },
        { buyerEmail: 'a@example.com', cardNumber: '123' },
        { cardNumber: CARDS.approveFast },
        { buyerEmail: 'a@example.com' },
        { buyerEmail: 'a@example.com', cardNumber: 4000000000000001 },
        { buyerEmail: ['a@example.com'], cardNumber: CARDS.approveFast },
        { buyerEmail: 'a@example.com', cardNumber: '4000 0000 0000 0001' },
        [VALID],
        {},
      ];
      for (const body of bodies) {
        const res = await buy('evt_naoexiste', body);
        expect({ body, status: res.status, text: res.text }).toEqual({
          body,
          status: 422,
          text: '{"error":"invalid_request"}',
        });
      }
    });

    it('JSON malformado → 422 (depois da chave)', async () => {
      const res = await api()
        .post('/api/partner/events/evt_naoexiste/purchases')
        .set('X-Api-Key', KEY)
        .set('Content-Type', 'application/json')
        .send('not json');
      expect(res.status).toBe(422);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.text).toBe('{"error":"invalid_request"}');
    });

    it('corpo sem Content-Type JSON → 422', async () => {
      const ev = await createPublishedEvent();
      const res = await api().post(`/api/partner/events/${ev.id}/purchases`).set('X-Api-Key', KEY).send('not json');
      expect(res.status).toBe(422);
    });

    it('evento inexistente, rascunho ou cancelado → 404 event_not_available', async () => {
      const draft = await createEventRow({ status: 'draft' });
      const cancelled = await createEventRow({ status: 'cancelled' });
      for (const id of ['evt_naoexiste', draft.id, cancelled.id]) {
        const res = await buy(id);
        expect(res.status).toBe(404);
        expect(res.text).toBe('{"error":"event_not_available"}');
      }
      expect(await ticketCounts(draft.id)).toEqual({});
    });

    it('404 vem antes de 409 e 409 sold_out quando lotado', async () => {
      const ev = await createPublishedEvent({ capacity: 1 });
      await buy(ev.id).expect(202);
      const res = await buy(ev.id);
      expect(res.status).toBe(409);
      expect(res.text).toBe('{"error":"sold_out"}');
      // lotado mas cancelado → 404 (evento indisponível tem precedência)
      await pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [ev.id]);
      await buy(ev.id).expect(404, { error: 'event_not_available' });
    });

    it('recusa libera a vaga para nova compra pela API (XF-06)', async () => {
      const ev = await createPublishedEvent({ capacity: 1 });
      const r = await buy(ev.id, { buyerEmail: 'a@example.com', cardNumber: CARDS.declineFast }).expect(202);
      await buy(ev.id).expect(409);
      await settlePayments([r.body.ticketId]);
      expect(await seatsOf(ev.id)).toBe(1);
      await buy(ev.id).expect(202);
    });
  });

  describe('GET /api/partner/tickets/:id (AC-F04-4, XF-06)', () => {
    it('ingresso da API: pending → confirmed após o gateway', async () => {
      const ev = await createPublishedEvent();
      const { body } = await buy(ev.id).expect(202);
      const r1 = await getTicket(body.ticketId).expect(200);
      expect(r1.body).toEqual({ ticketId: body.ticketId, code: body.code, eventId: ev.id, status: 'pending', checkedIn: false });
      await settlePayments([body.ticketId]);
      const r2 = await getTicket(body.ticketId).expect(200);
      expect(r2.body.status).toBe('confirmed');
    });

    it('checkedIn reflete checked_in_at', async () => {
      const ev = await createPublishedEvent();
      const { body } = await buy(ev.id).expect(202);
      await settlePayments([body.ticketId]);
      await pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [body.ticketId]);
      expect((await getTicket(body.ticketId).expect(200)).body.checkedIn).toBe(true);
    });

    it('ingresso comprado na vitrine é consultável e divide as vagas (XF-06)', async () => {
      const ev = await createPublishedEvent({ capacity: 2 });
      await buy(ev.id, { buyerEmail: 't2@example.com', cardNumber: CARDS.declineSlow }).expect(202);
      const p = await createUserViaSignup();
      const web = await p.agent.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.approveFast });
      expect(web.status).toBe(302);
      expect(await seatsOf(ev.id)).toBe(0);
      const page = await p.agent.get(`/events/${ev.id}`).expect(200);
      expect(page.text).toContain('Ingressos esgotados');
      await buy(ev.id).expect(409, { error: 'sold_out' });

      const { rows } = await pool.query<{ id: string }>(`SELECT id FROM tickets WHERE channel = 'web' AND event_id = $1`, [ev.id]);
      expect(rows).toHaveLength(1);
      await settlePayments();
      const res = await getTicket(rows[0].id).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['checkedIn', 'code', 'eventId', 'status', 'ticketId']);
      expect(res.body.status).toBe('confirmed');
      expect(await seatsOf(ev.id)).toBe(1); // a recusa (…0004) liberou uma vaga
    });

    it('inexistente → 404 ticket_not_found', async () => {
      const res = await getTicket('tkt_naoexiste');
      expect(res.status).toBe(404);
      expect(res.text).toBe('{"error":"ticket_not_found"}');
    });
  });

  describe('XF-05 — evento criado na gestão (F02)', () => {
    it('rascunho fora da lista e 404; publicado aparece com priceCents e availableSeats', async () => {
      const org = await agentFor('orgA');
      const startsAt = toLocalInputValue(new Date(Date.now() + 30 * 864e5));
      const created = await org
        .post('/org/events/new')
        .type('form')
        .send({ name: 'E1', startsAt, venue: 'Porão', capacity: '2', price: '100,00' });
      expect(created.status).toBe(302);
      const id = /evt_[a-z0-9]+/.exec(created.headers.location)![0];
      expect(await seatsOf(id)).toBeUndefined();
      await buy(id).expect(404, { error: 'event_not_available' });

      expect((await org.post(`/org/events/${id}/publish`).type('form').send({})).status).toBe(302);
      const list = await listEvents().expect(200);
      const e = (list.body as Array<Record<string, unknown>>).find((x) => x.id === id)!;
      expect(Object.keys(e).sort()).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
      expect(e).toMatchObject({ name: 'E1', priceCents: 10000, availableSeats: 2 });
      expect(e.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    });
  });
});
