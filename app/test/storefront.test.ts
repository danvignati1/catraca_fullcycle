// F03 — vitrine, página do evento, compra web e "Meus ingressos" (AC-F03-1..4, AC-F03-8, XF-02, XF-04).
import { beforeEach, describe, expect, it } from 'vitest';
import { toLocalInputValue } from '../src/lib/format';
import {
  agentFor,
  anonAgent,
  buyTicket,
  CARDS,
  createEventRow,
  createPublishedEvent,
  createUserViaSignup,
  pool,
  resetDb,
  settlePayments,
  ticketCounts,
  type Agent,
} from './helpers';

beforeEach(resetDb);

const FUT = () => toLocalInputValue(new Date(Date.now() + 30 * 864e5));

async function orgCreateEvent(org: Agent, o: Record<string, string> = {}): Promise<string> {
  const res = await org
    .post('/org/events/new')
    .type('form')
    .send({ name: 'E1', startsAt: FUT(), venue: 'Porão', capacity: '2', price: '100,00', ...o });
  expect(res.status).toBe(302);
  return /evt_[a-z0-9]{10}/.exec(res.headers.location)![0];
}

async function orgEdit(org: Agent, id: string, o: Record<string, string>) {
  const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
  const e = rows[0];
  return org
    .post(`/org/events/${id}`)
    .type('form')
    .send({
      name: e.name,
      venue: e.venue,
      startsAt: toLocalInputValue(e.starts_at),
      capacity: String(e.capacity),
      price: String(e.price_cents / 100),
      ...o,
    });
}

function buy(agent: Agent, eventId: string, cardNumber: string = CARDS.approveFast) {
  return agent.post(`/events/${eventId}/purchase`).type('form').send({ cardNumber });
}

async function countTickets(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets');
  return rows[0].n;
}

/** Linhas de "Meus ingressos": [eventId, status, code]. */
function rowsOf(html: string): { eventId: string; status: string; code: string }[] {
  const out = [];
  const re = /<tr data-event-id="(evt_[a-z0-9]+)" data-status="([a-z]+)">[\s\S]*?<td class="ticket-code">([A-Z0-9]+)<\/td>/g;
  let m;
  while ((m = re.exec(html))) out.push({ eventId: m[1], status: m[2], code: m[3] });
  return out;
}

describe('AC-F03-1 / XF-04 — vitrine só com publicados (R02)', () => {
  it('rascunho fora da vitrine e 404; publicado aparece com preço e vagas; cancelado some e 404', async () => {
    const org = await agentFor('orgA');
    const id = await orgCreateEvent(org, { name: 'Festa Rascunho' });
    const anon = anonAgent();
    expect((await anon.get('/')).text).not.toContain('Festa Rascunho');
    const p404 = await anon.get(`/events/${id}`);
    expect(p404.status).toBe(404);
    expect(p404.text).toContain('Página não encontrada');
    expect(p404.text).not.toContain('Festa Rascunho');

    expect((await org.post(`/org/events/${id}/publish`)).status).toBe(302);
    const home = await anon.get('/');
    expect(home.text).toContain('Festa Rascunho');
    expect(home.text).toContain('R$ 100,00');
    expect(home.text).toContain('2 vagas disponíveis');
    expect(home.text).toContain(`href="/events/${id}"`);
    const page = await anon.get(`/events/${id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Entre para comprar');
    expect(page.text).toContain(`/login?next=${encodeURIComponent(`/events/${id}`)}`);
    expect(page.text).not.toContain('name="cardNumber"');

    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    expect((await anon.get('/')).text).not.toContain('Festa Rascunho');
    expect((await anon.get(`/events/${id}`)).status).toBe(404);
  });

  it('vitrine vazia, ordem por data, logado também vê', async () => {
    expect((await anonAgent().get('/')).text).toContain('Nenhum evento à venda');
    await createPublishedEvent({ name: 'Segundo', startsAt: new Date(Date.now() + 20 * 864e5) });
    await createPublishedEvent({ name: 'Primeiro', startsAt: new Date(Date.now() + 10 * 864e5) });
    const { agent } = await createUserViaSignup();
    const html = (await agent.get('/')).text;
    expect(html.indexOf('Primeiro')).toBeGreaterThan(-1);
    expect(html.indexOf('Primeiro')).toBeLessThan(html.indexOf('Segundo'));
  });

  it('organizador na página do evento vê aviso e não compra (403 no POST)', async () => {
    const ev = await createPublishedEvent();
    const org = await agentFor('orgA');
    const page = await org.get(`/events/${ev.id}`);
    expect(page.text).toContain('Organizadores não compram ingressos');
    expect(page.text).not.toContain('name="cardNumber"');
    expect((await buy(org, ev.id)).status).toBe(403);
    expect(await countTickets()).toBe(0);
  });

  it('id inexistente → 404', async () => {
    expect((await anonAgent().get('/events/evt_naoexiste0')).status).toBe(404);
  });
});

describe('AC-F03-2 / XF-02 — compra web → Meus ingressos (R06, R08, R09)', () => {
  it('compra responde na hora, aparece pendente com código, depois confirmado; seed não vê', async () => {
    const ev = await createPublishedEvent({ name: 'Show Signup', capacity: 2 });
    const n = await createUserViaSignup();
    const page = await n.agent.get(`/events/${ev.id}`);
    expect(page.text).toContain('name="cardNumber"');
    expect(page.text).toContain('Comprar ingresso');

    const t0 = Date.now();
    const res = await buy(n.agent, ev.id);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/my/tickets');

    const mine = await n.agent.get('/my/tickets');
    expect(mine.status).toBe(200);
    expect(mine.headers['cache-control']).toContain('no-store');
    expect(mine.text).toContain('Compra recebida! Status: pendente');
    expect(mine.text).toContain('Show Signup');
    expect(mine.text).toContain('pendente');
    const rows = rowsOf(mine.text);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventId: ev.id, status: 'pending' });
    expect(rows[0].code).toMatch(/^[A-Z0-9]{8}$/);

    await settlePayments();
    const after = await n.agent.get('/my/tickets');
    expect(rowsOf(after.text)[0]).toMatchObject({ eventId: ev.id, status: 'confirmed', code: rows[0].code });
    expect(after.text).toContain('confirmado');
    expect(after.text).not.toContain('Compra recebida!'); // flash só uma vez

    const seed = await agentFor('participant');
    const seedPage = await seed.get('/my/tickets');
    expect(seedPage.text).not.toContain(rows[0].code);
    expect(seedPage.text).not.toContain('Show Signup');
    expect(seedPage.text).toContain('Você ainda não tem ingressos');

    const { rows: db } = await pool.query('SELECT user_id, buyer_email, channel FROM tickets');
    expect(db[0]).toEqual({ user_id: n.id, buyer_email: n.email, channel: 'web' });
  });

  it('recusado aparece como "recusado"; mais recentes primeiro', async () => {
    const e1 = await createPublishedEvent({ name: 'Antigo' });
    const e2 = await createPublishedEvent({ name: 'Novo' });
    const n = await createUserViaSignup();
    await buy(n.agent, e1.id, CARDS.declineFast);
    await buy(n.agent, e2.id, CARDS.approveSlow);
    await settlePayments();
    const html = (await n.agent.get('/my/tickets')).text;
    const rows = rowsOf(html);
    expect(rows.map((r) => [r.eventId, r.status])).toEqual([
      [e2.id, 'confirmed'],
      [e1.id, 'declined'],
    ]);
    expect(html).toContain('recusado');
  });
});

describe('AC-F03-3 / AC-F03-4 — esgotado (R05, R07)', () => {
  it('pendente ocupa vaga: página mostra esgotado no lugar do form; POST → 409 sem ticket; recusa reabre', async () => {
    const ev = await createPublishedEvent({ capacity: 1 });
    const n = await createUserViaSignup();
    expect((await buy(n.agent, ev.id, CARDS.declineSlow)).status).toBe(302);

    const p = await agentFor('participant');
    const page = await p.get(`/events/${ev.id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Ingressos esgotados');
    expect(page.text).not.toContain('name="cardNumber"');
    expect(page.text).not.toContain('Comprar ingresso');
    expect((await anonAgent().get('/')).text).toContain('Ingressos esgotados');

    const res = await buy(p, ev.id);
    expect(res.status).toBe(409);
    expect(res.text).toContain('Ingressos esgotados');
    expect(await countTickets()).toBe(1);

    await settlePayments();
    expect((await n.agent.get('/my/tickets')).text).toContain('recusado');
    const reopened = await p.get(`/events/${ev.id}`);
    expect(reopened.text).toContain('name="cardNumber"');
    expect(reopened.text).not.toContain('Ingressos esgotados');
    expect((await buy(p, ev.id)).status).toBe(302);
  });

  it('XF-04: esgotado → aumentar lotação na gestão volta a vender; reduzir abaixo das vendidas → 422', async () => {
    const org = await agentFor('orgA');
    const id = await orgCreateEvent(org, { capacity: '1' });
    await org.post(`/org/events/${id}/publish`);
    const n = await createUserViaSignup();
    const p = await agentFor('participant');
    expect((await buy(n.agent, id)).status).toBe(302);
    expect((await p.get(`/events/${id}`)).text).toContain('Ingressos esgotados');

    expect((await orgEdit(org, id, { capacity: '2' })).status).toBe(302);
    expect((await p.get(`/events/${id}`)).text).toContain('name="cardNumber"');
    expect((await buy(p, id, CARDS.approveSlow)).status).toBe(302);

    await settlePayments((await pool.query('SELECT id FROM tickets WHERE user_id = $1', [n.id])).rows.map((r) => r.id));
    expect(await ticketCounts(id)).toEqual({ confirmed: 1, pending: 1 });
    const reduce = await orgEdit(org, id, { capacity: '1' });
    expect(reduce.status).toBe(422);
    const { rows } = await pool.query('SELECT capacity FROM events WHERE id = $1', [id]);
    expect(rows[0].capacity).toBe(2);
  });

  it('XF-04: mudar preço vale só para compras posteriores', async () => {
    const org = await agentFor('orgA');
    const id = await orgCreateEvent(org, { capacity: '2', price: '100,00' });
    await org.post(`/org/events/${id}/publish`);
    const n = await createUserViaSignup();
    await buy(n.agent, id);
    expect((await orgEdit(org, id, { price: '150,00', capacity: '3' })).status).toBe(302);
    expect((await anonAgent().get('/')).text).toContain('R$ 150,00');
    await buy(n.agent, id);
    const { rows } = await pool.query<{ price_cents: number }>(
      'SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at',
      [id],
    );
    expect(rows.map((r) => r.price_cents)).toEqual([10000, 15000]);
  });
});

describe('validação e acesso (AC-F03-6, AC-F03-8)', () => {
  it.each(['123', '40000000000000011', '', 'abcdabcdabcdabcd'])('cartão "%s" → 422 sem ticket', async (card) => {
    const ev = await createPublishedEvent();
    const n = await createUserViaSignup();
    const res = await buy(n.agent, ev.id, card);
    expect(res.status).toBe(422);
    expect(res.text).toContain('Número do cartão deve ter 16 dígitos');
    expect(res.text).toContain('name="cardNumber"');
    expect(await countTickets()).toBe(0);
  });

  it('POST em rascunho/cancelado/inexistente → 404 sem ticket', async () => {
    const n = await createUserViaSignup();
    const draft = await createEventRow({ status: 'draft' });
    const cancelled = await createEventRow({ status: 'cancelled' });
    for (const id of [draft.id, cancelled.id, 'evt_naoexiste0']) {
      expect((await buy(n.agent, id)).status).toBe(404);
    }
    expect(await countTickets()).toBe(0);
  });

  it('visitante: /my/tickets e POST de compra → 302 /login, sem ticket', async () => {
    const ev = await createPublishedEvent();
    const anon = anonAgent();
    const mine = await anon.get('/my/tickets');
    expect(mine.status).toBe(302);
    expect(mine.headers.location).toBe('/login?next=%2Fmy%2Ftickets');
    const res = await buy(anon, ev.id);
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/login\?next=/);
    expect(await countTickets()).toBe(0);
    // após o login, o GET do caminho da compra volta para a página do evento
    const back = await anon.get(`/events/${ev.id}/purchase`);
    expect(back.status).toBe(302);
    expect(back.headers.location).toBe(`/events/${ev.id}`);
  });

  it('organizador em /my/tickets → 403', async () => {
    expect((await (await agentFor('orgA')).get('/my/tickets')).status).toBe(403);
  });

  it('ingressos de outro participante (inclusive canal partner) não aparecem', async () => {
    const ev = await createPublishedEvent({ name: 'Privado' });
    const n = await createUserViaSignup();
    const t = await buyTicket(ev.id, { buyerEmail: n.email }); // compra de parceiro com o mesmo e-mail, sem usuário
    const html = (await n.agent.get('/my/tickets')).text;
    expect(html).not.toContain(t.code);
  });

  it('HTML escapado na vitrine e na página', async () => {
    const ev = await createPublishedEvent({ name: '<script>x</script>' });
    expect((await anonAgent().get('/')).text).not.toContain('<script>x</script>');
    expect((await anonAgent().get(`/events/${ev.id}`)).text).toContain('&lt;script&gt;');
  });
});
