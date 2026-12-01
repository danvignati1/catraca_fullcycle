// F05 — check-in (AC-F05-1, AC-F05-3, R10, R13) e seções na página de gestão (XF-07, XF-08).
import { beforeEach, describe, expect, it } from 'vitest';
import { checkIn, CHECKIN_MESSAGES as M } from '../src/checkin/checkinService';
import {
  agentFor,
  buyConfirmedTicket,
  buyTicket,
  CARDS,
  createEventRow,
  getUser,
  pool,
  resetDb,
  settlePayments,
  ticketRow,
  type Agent,
} from './helpers';

beforeEach(resetDb);

function resultOf(html: string): { ok: string; message: string } | null {
  const m = /<p class="checkin-result" data-ok="(true|false)">([^<]*)<\/p>/.exec(html);
  return m ? { ok: m[1], message: m[2] } : null;
}

function statsOf(html: string): Record<string, string> {
  return Object.fromEntries([...html.matchAll(/data-stat="([a-z]+)">([^<]*)</g)].map((m) => [m[1], m[2]]));
}

async function postCheckin(agent: Agent, eventId: string, code: string) {
  return agent.post(`/org/events/${eventId}/checkin`).type('form').send({ code });
}

async function cancelInDb(eventId: string) {
  await pool.query("UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1", [eventId]);
  const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
  return rows[0];
}

describe('checkinService.checkIn — ordem de R10', () => {
  it('inexistente → inválido; confirmado → liberada; de novo → já utilizado', async () => {
    const ev = await createEventRow();
    const t = await buyConfirmedTicket(ev.id);
    expect(await checkIn(ev, 'ZZZZZZZZ')).toEqual({ ok: false, message: M.invalid });
    expect(await checkIn(ev, '')).toEqual({ ok: false, message: M.invalid });
    expect(await checkIn(ev, t.code)).toEqual({ ok: true, message: 'Entrada liberada' });
    expect((await ticketRow(t.id))!.checked_in_at).not.toBeNull();
    expect(await checkIn(ev, t.code)).toEqual({ ok: false, message: 'Ingresso já utilizado' });
  });

  it('pendente, recusado → não confirmado', async () => {
    const ev = await createEventRow();
    const p = await buyTicket(ev.id, { cardNumber: CARDS.declineSlow });
    const d = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
    await settlePayments([d.id]);
    expect(await checkIn(ev, p.code)).toEqual({ ok: false, message: 'Ingresso não confirmado' });
    expect(await checkIn(ev, d.code)).toEqual({ ok: false, message: 'Ingresso não confirmado' });
    expect((await ticketRow(p.id))!.checked_in_at).toBeNull();
  });

  it('código de outro evento → inválido (mesmo confirmado)', async () => {
    const ev = await createEventRow();
    const other = await createEventRow({ organizer: 'orgB' });
    const t = await buyConfirmedTicket(other.id);
    expect(await checkIn(ev, t.code)).toEqual({ ok: false, message: 'Ingresso inválido para este evento' });
    expect((await ticketRow(t.id))!.checked_in_at).toBeNull();
  });

  it('minúsculas e espaços são aceitos', async () => {
    const ev = await createEventRow();
    const t = await buyConfirmedTicket(ev.id);
    expect(await checkIn(ev, `  ${t.code.toLowerCase()} `)).toEqual({ ok: true, message: 'Entrada liberada' });
  });

  it('precedência em evento cancelado: outro evento → inválido; pendente/confirmado/usado/estornado → cancelado', async () => {
    const ev = await createEventRow();
    const other = await createEventRow();
    const conf = await buyConfirmedTicket(ev.id);
    const used = await buyConfirmedTicket(ev.id);
    await checkIn(ev, used.code);
    const pend = await buyTicket(ev.id, { cardNumber: CARDS.declineSlow });
    const refunded = await buyConfirmedTicket(ev.id);
    const foreign = await buyConfirmedTicket(other.id);
    const cancelled = await cancelInDb(ev.id);
    await pool.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [refunded.id]);

    expect(await checkIn(cancelled, foreign.code)).toEqual({ ok: false, message: 'Ingresso inválido para este evento' });
    expect(await checkIn(cancelled, 'ZZZZZZZZ')).toEqual({ ok: false, message: 'Ingresso inválido para este evento' });
    for (const t of [conf, used, pend, refunded]) {
      expect(await checkIn(cancelled, t.code)).toEqual({ ok: false, message: 'Evento cancelado' });
    }
    expect((await ticketRow(conf.id))!.checked_in_at).toBeNull();
  });

  it('check-ins simultâneos do mesmo código: só um libera', async () => {
    const ev = await createEventRow();
    const t = await buyConfirmedTicket(ev.id);
    const results = await Promise.all(Array.from({ length: 10 }, () => checkIn(ev, t.code)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => r.message === 'Ingresso já utilizado')).toHaveLength(9);
  });
});

describe('POST /org/events/:id/checkin', () => {
  it('200 com a mensagem na seção de check-in e o painel atualizado', async () => {
    const org = await agentFor('orgA');
    const ev = await createEventRow({ capacity: 3 });
    const t = await buyConfirmedTicket(ev.id);

    const page = await org.get(`/org/events/${ev.id}`).expect(200);
    expect(page.text).toContain(`action="/org/events/${ev.id}/checkin"`);
    expect(page.text).toContain('name="code"');
    expect(page.text).toContain('Validar');
    expect(resultOf(page.text)).toBeNull();
    expect(statsOf(page.text).checkins).toBe('0');

    const res = await postCheckin(org, ev.id, t.code.toLowerCase());
    expect(res.status).toBe(200);
    expect(resultOf(res.text)).toEqual({ ok: 'true', message: 'Entrada liberada' });
    expect(statsOf(res.text)).toMatchObject({ confirmed: '1', checkins: '1' });

    const again = await postCheckin(org, ev.id, t.code);
    expect(again.status).toBe(200);
    expect(resultOf(again.text)).toEqual({ ok: 'false', message: 'Ingresso já utilizado' });

    const bad = await postCheckin(org, ev.id, 'ZZZZZZZZ');
    expect(resultOf(bad.text)).toEqual({ ok: 'false', message: 'Ingresso inválido para este evento' });
  });

  it('código de evento de outro organizador → inválido (XF-07)', async () => {
    const org = await agentFor('orgA');
    const ev = await createEventRow();
    const evB = await createEventRow({ organizer: 'orgB' });
    const t = await buyConfirmedTicket(evB.id);
    const res = await postCheckin(org, ev.id, t.code);
    expect(resultOf(res.text)).toEqual({ ok: 'false', message: 'Ingresso inválido para este evento' });
  });

  it('evento cancelado: formulário disponível e mensagem Evento cancelado', async () => {
    const org = await agentFor('orgA');
    const ev = await createEventRow();
    const t = await buyConfirmedTicket(ev.id);
    await cancelInDb(ev.id);
    const page = await org.get(`/org/events/${ev.id}`).expect(200);
    expect(page.text).toContain('name="code"');
    const res = await postCheckin(org, ev.id, t.code);
    expect(res.status).toBe(200);
    expect(resultOf(res.text)).toEqual({ ok: 'false', message: 'Evento cancelado' });
  });

  it('outro organizador → 404 sem dados do evento; ingresso inalterado (R13)', async () => {
    const orgB = await agentFor('orgB');
    const ev = await createEventRow({ name: 'Show Secreto do A', priceCents: 12345 });
    const t = await buyConfirmedTicket(ev.id);
    for (const res of [await orgB.get(`/org/events/${ev.id}`), await postCheckin(orgB, ev.id, t.code)]) {
      expect(res.status).toBe(404);
      expect(res.text).toContain('Página não encontrada');
      expect(res.text).not.toContain('Show Secreto do A');
      expect(res.text).not.toContain(t.code);
      expect(res.text).not.toContain('123,45');
      expect(res.text).not.toContain('data-stat');
      expect(res.text).not.toContain('checkin-result');
    }
    expect((await ticketRow(t.id))!.checked_in_at).toBeNull();
  });

  it('participante → 403; anônimo → login', async () => {
    const ev = await createEventRow();
    const p = await agentFor('participant');
    expect((await postCheckin(p, ev.id, 'X')).status).toBe(403);
    const anon = (await import('./helpers')).anonAgent();
    const r = await postCheckin(anon, ev.id, 'X');
    expect(r.status).toBe(302);
    expect(r.headers.location).toMatch(/^\/login/);
  });
});

describe('integração com F03 (XF-08)', () => {
  it('compra web confirmada pelo worker libera; pendente não; painel soma preço de cada compra', async () => {
    const org = await agentFor('orgA');
    const participant = await agentFor('participant');
    const user = await getUser('participant');
    const ev = await createEventRow({ capacity: 2, priceCents: 10000 });

    // passo 9 do brief: 1 confirmado (web) + 1 recusado; muda preço/lotação; +2 confirmados
    await participant.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.approveFast }).expect(302);
    await participant.post(`/events/${ev.id}/purchase`).type('form').send({ cardNumber: CARDS.declineFast }).expect(302);
    await settlePayments();
    await pool.query('UPDATE events SET price_cents = 15000, capacity = 3 WHERE id = $1', [ev.id]);
    await buyConfirmedTicket(ev.id);
    await buyConfirmedTicket(ev.id);

    const page = await org.get(`/org/events/${ev.id}`).expect(200);
    expect(statsOf(page.text)).toEqual({
      confirmed: '3',
      pending: '0',
      checkins: '0',
      available: '0',
      revenue: 'R$ 400,00',
      refunded: '0',
    });
    for (const label of ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados']) {
      expect(page.text).toContain(`<dt>${label}</dt>`);
    }

    const { rows } = await pool.query<{ code: string }>(
      "SELECT code FROM tickets WHERE event_id = $1 AND user_id = $2 AND status = 'confirmed'",
      [ev.id, user.id],
    );
    const res = await postCheckin(org, ev.id, rows[0].code);
    expect(resultOf(res.text)).toEqual({ ok: 'true', message: 'Entrada liberada' });
    expect(statsOf(res.text)).toMatchObject({ confirmed: '3', checkins: '1' });

    const ev2 = await createEventRow({ capacity: 3 });
    const pend = await buyTicket(ev2.id, { cardNumber: CARDS.declineSlow, userId: user.id });
    const r2 = await postCheckin(org, ev2.id, pend.code);
    expect(resultOf(r2.text)).toEqual({ ok: 'false', message: 'Ingresso não confirmado' });
    expect(statsOf(r2.text)).toMatchObject({ pending: '1', available: '2' });
  });

  it('painel de evento cancelado com estornado: Estornados 1, Vagas 0, Receita R$ 0,00', async () => {
    const org = await agentFor('orgA');
    const ev = await createEventRow({ capacity: 4 });
    const t = await buyConfirmedTicket(ev.id);
    await pool.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [t.id]);
    await cancelInDb(ev.id);
    const page = await org.get(`/org/events/${ev.id}`).expect(200);
    expect(statsOf(page.text)).toMatchObject({ refunded: '1', available: '0', revenue: 'R$ 0,00', confirmed: '0' });
  });
});
