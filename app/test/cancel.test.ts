// F06 — Cancelamento de evento (AC-F06-1..4, XF-09, XF-10).
import { beforeEach, describe, expect, it } from 'vitest';
import { cancel } from '../src/cancel/cancelService';
import { processDueAttempts } from '../src/sales/gatewayWorker';
import { availableSeats, listOnSale } from '../src/sales/availability';
import { purchase } from '../src/sales/purchaseService';
import { toLocalInputValue } from '../src/lib/format';
import {
  agentFor,
  anonAgent,
  createUserViaSignup,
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

describe('POST /org/events/:id/cancel e página de gestão', () => {
  const FUT = () => toLocalInputValue(new Date(Date.now() + 60 * 864e5));

  async function eventRow(id: string) {
    const { rows } = await pool.query('SELECT status, name, venue, starts_at, capacity, price_cents FROM events WHERE id = $1', [id]);
    return rows[0];
  }

  it('AC-F06-1/2, XF-09/10: seção só para publicado; cancelar muda tudo antes da resposta; tardio não altera', async () => {
    const a = await agentFor('orgA');
    const ev = await createPublishedEvent({ capacity: 5, priceCents: 5000 });

    const page = await a.get(`/org/events/${ev.id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('data-section="cancel"');
    expect(page.text).toContain(`action="/org/events/${ev.id}/cancel"`);
    expect(page.text).toContain('Cancelar evento');

    const p1 = await createUserViaSignup();
    const p2 = await createUserViaSignup();
    expect((await p1.agent.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.approveSlow })).status).toBe(302);
    expect((await p2.agent.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.approveFast })).status).toBe(302);
    const { rows: ts } = await pool.query('SELECT id, user_id FROM tickets WHERE event_id = $1', [ev.id]);
    const t5 = ts.find((t) => t.user_id === p1.id)!.id as string;
    const t6 = ts.find((t) => t.user_id === p2.id)!.id as string;
    await settlePayments([t6]);
    expect((await ticketRow(t6))!.status).toBe('confirmed');
    expect((await ticketRow(t5))!.status).toBe('pending');

    const res = await a.post(`/org/events/${ev.id}/cancel`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/org/events/${ev.id}`);
    // Já na resposta:
    expect((await eventRow(ev.id)).status).toBe('cancelled');
    expect((await ticketRow(t6))!.status).toBe('refunded');
    expect((await ticketRow(t5))!.status).toBe('cancelled');

    const after = await a.get(`/org/events/${ev.id}`);
    expect(after.status).toBe(200);
    expect(after.text).toContain('Evento cancelado. 1 ingressos estornados e 1 cancelados.');
    expect(after.text).toContain('Evento cancelado');
    expect(after.text).not.toContain('name="capacity"');
    expect(after.text).not.toContain('Publicar');
    expect(after.text).not.toContain('Cancelar evento');

    // Resposta tardia do gateway para T5.
    await settlePayments();
    expect((await ticketRow(t5))!.status).toBe('cancelled');
    expect((await ticketRow(t6))!.status).toBe('refunded');

    // AC-F06-4: vitrine, página pública, compra e vagas.
    const anon = anonAgent();
    expect((await anon.get('/')).text).not.toContain(ev.id);
    expect((await anon.get(`/events/${ev.id}`)).status).toBe(404);
    const buy = await p2.agent.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.approveFast });
    expect(buy.status).toBe(404);
    expect(await ticketCounts(ev.id)).toEqual({ refunded: 1, cancelled: 1 });
    expect((await listOnSale()).map((e) => e.id)).not.toContain(ev.id);
    const { rows: occ } = await pool.query(
      `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`,
      [ev.id],
    );
    expect(occ[0].n).toBe(0);
    expect(availableSeats({ status: 'cancelled', capacity: 5 }, occ[0].n)).toBe(0);
  });

  it('AC-F06-3: evento cancelado não pode ser editado, republicado nem cancelado de novo (409, nada muda)', async () => {
    const a = await agentFor('orgA');
    const ev = await createPublishedEvent({ capacity: 5 });
    expect((await a.post(`/org/events/${ev.id}/cancel`)).status).toBe(302);
    const before = await eventRow(ev.id);

    const edit = await a
      .post(`/org/events/${ev.id}`)
      .type('form')
      .send({ name: 'Outro nome', startsAt: FUT(), venue: 'Outro', capacity: '9', price: '10,00' });
    expect(edit.status).toBe(409);
    expect(edit.text).not.toContain('name="capacity"');
    const pub = await a.post(`/org/events/${ev.id}/publish`);
    expect(pub.status).toBe(409);
    const again = await a.post(`/org/events/${ev.id}/cancel`);
    expect(again.status).toBe(409);
    expect(again.text).toContain('Só é possível cancelar evento publicado');
    expect(again.text).not.toContain('Cancelar evento');
    expect(await eventRow(ev.id)).toEqual(before);
  });

  it('rascunho: sem botão de cancelar; POST cancel → 409 e continua draft', async () => {
    const a = await agentFor('orgA');
    const draft = await createEventRow({ status: 'draft' });
    const page = await a.get(`/org/events/${draft.id}`);
    expect(page.text).not.toContain('Cancelar evento');
    expect(page.text).toContain('Publicar');
    const res = await a.post(`/org/events/${draft.id}/cancel`);
    expect(res.status).toBe(409);
    expect(res.text).toContain('Só é possível cancelar evento publicado');
    expect((await eventRow(draft.id)).status).toBe('draft');
  });

  it('XF-09: outro organizador → 404 sem dados (antes e depois do cancelamento); participante/anônimo bloqueados', async () => {
    const a = await agentFor('orgA');
    const b = await agentFor('orgB');
    const e7 = await createPublishedEvent({ name: 'Evento Sete Secreto' });
    const denied = await b.post(`/org/events/${e7.id}/cancel`);
    expect(denied.status).toBe(404);
    expect(denied.text).not.toContain('Evento Sete Secreto');
    expect((await eventRow(e7.id)).status).toBe('published');

    const p = await agentFor('participant');
    expect((await p.post(`/org/events/${e7.id}/cancel`)).status).toBe(403);
    const anon = await anonAgent().post(`/org/events/${e7.id}/cancel`);
    expect(anon.status).toBe(302);
    expect(anon.headers.location).toMatch(/^\/login/);
    expect((await eventRow(e7.id)).status).toBe('published');

    const e3 = await createPublishedEvent({ name: 'Evento Tres Secreto' });
    expect((await a.post(`/org/events/${e3.id}/cancel`)).status).toBe(302);
    const g = await b.get(`/org/events/${e3.id}`);
    expect(g.status).toBe(404);
    expect(g.text).not.toContain('Evento Tres Secreto');
  });
});
