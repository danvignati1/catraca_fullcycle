// F02 — Gestão de eventos: AC-F02-1..6 e XF-01.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadOwnedEvent, ownedEvent } from '../src/events/guard';
import { renderManagementPage } from '../src/events/managementPage';
import { listSections, registerManagementSection, unregisterManagementSection } from '../src/events/managementRegistry';
import { lockEvent, occupiedSeats, type EventRow } from '../src/events/service';
import { requireRole } from '../src/auth/middleware';
import { withTx } from '../src/db/pool';
import { toLocalInputValue } from '../src/lib/format';
import { newId, newTicketCode } from '../src/lib/ids';
import { asyncHandler } from '../src/lib/http';
import { agentFor, anonAgent, createUserViaSignup, getApp, getUser, pool, resetDb, type Agent } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const FUT = () => toLocalInputValue(new Date(Date.now() + 30 * DAY));
const ONTEM = () => toLocalInputValue(new Date(Date.now() - DAY));

type Form = Partial<Record<'name' | 'startsAt' | 'venue' | 'capacity' | 'price', string>>;
const validForm = (o: Form = {}): Form => ({
  name: 'E1',
  startsAt: FUT(),
  venue: 'Porão',
  capacity: '2',
  price: '100,00',
  ...o,
});

async function createEvent(agent: Agent, o: Form = {}): Promise<string> {
  const res = await agent.post('/org/events/new').type('form').send(validForm(o));
  expect(res.status).toBe(302);
  const m = /^\/org\/events\/(evt_[a-z0-9]{10})$/.exec(res.headers.location);
  expect(m).not.toBeNull();
  return m![1];
}

async function eventRow(id: string): Promise<EventRow> {
  const { rows } = await pool.query<EventRow>('SELECT * FROM events WHERE id = $1', [id]);
  return rows[0];
}

async function countEvents(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM events');
  return rows[0].n;
}

async function insertTicket(eventId: string, status: string, priceCents = 10000): Promise<string> {
  const id = newId('tkt');
  await pool.query(
    `INSERT INTO tickets (id, event_id, buyer_email, code, status, price_cents, channel)
     VALUES ($1, $2, 'comprador@ex.com', $3, $4, $5, 'web')`,
    [id, eventId, newTicketCode(), status, priceCents],
  );
  return id;
}

/** Corpo de edição com os valores atuais do evento + overrides. */
async function editForm(id: string, o: Form = {}): Promise<Form> {
  const e = await eventRow(id);
  return validForm({
    name: e.name,
    venue: e.venue,
    startsAt: toLocalInputValue(e.starts_at),
    capacity: String(e.capacity),
    price: `${e.price_cents / 100}`,
    ...o,
  });
}

beforeEach(resetDb);

describe('AC-F02-1 — criação com validação (R01)', () => {
  it('cria evento válido → 302 para a página de gestão, com flash e dados', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    const row = await eventRow(id);
    expect(row).toMatchObject({ name: 'E1', venue: 'Porão', capacity: 2, price_cents: 10000, status: 'draft' });
    expect(row.organizer_id).toBe((await getUser('orgA')).id);
    const page = await a.get(`/org/events/${id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Evento criado');
    expect(page.text).toContain('E1');
    expect(page.text).toContain('rascunho');
    expect(page.text).toContain('R$ 100,00');
    expect(page.text).toMatch(/data-field="capacity">2</);
  });

  it('formulário de criação tem os campos esperados', async () => {
    const a = await agentFor('orgA');
    const res = await a.get('/org/events/new');
    expect(res.status).toBe(200);
    for (const f of ['name="name"', 'type="datetime-local" name="startsAt"', 'name="venue"', 'name="capacity"', 'name="price"']) {
      expect(res.text).toContain(f);
    }
  });

  it.each([
    ['sem venue', { venue: '' }, 'Local é obrigatório'],
    ['sem nome', { name: '   ' }, 'Nome é obrigatório'],
    ['sem data', { startsAt: '' }, 'Data de início é obrigatória'],
    ['capacity=0', { capacity: '0' }, 'Lotação deve ser um inteiro maior ou igual a 1'],
    ['capacity=1.5', { capacity: '1.5' }, 'Lotação deve ser um inteiro maior ou igual a 1'],
    ['price=0', { price: '0' }, 'Preço deve ser maior que zero'],
    ['price=-5', { price: '-5' }, 'Preço deve ser maior que zero'],
  ] as [string, Form, string][])('%s → 422 com mensagem e nada gravado', async (_label, o, msg) => {
    const a = await agentFor('orgA');
    const res = await a.post('/org/events/new').type('form').send(validForm({ name: 'Meu Show', ...o }));
    expect(res.status).toBe(422);
    expect(res.text).toContain(msg);
    expect(await countEvents()).toBe(0);
  });

  it('erro re-renderiza o formulário com os valores enviados', async () => {
    const a = await agentFor('orgA');
    const res = await a.post('/org/events/new').type('form').send(validForm({ name: 'Festa X', capacity: '0' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('value="Festa X"');
    expect(res.text).toContain('value="Porão"');
  });

  it.each(['100', '100,00', '100.00'])('aceita preço %s', async (price) => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { price });
    expect((await eventRow(id)).price_cents).toBe(10000);
  });
});

describe('AC-F02-2 — data no passado (R01)', () => {
  it('criação com data de ontem → 422 e nada gravado', async () => {
    const a = await agentFor('orgA');
    const res = await a.post('/org/events/new').type('form').send(validForm({ startsAt: ONTEM() }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('A data de início precisa estar no futuro');
    expect(await countEvents()).toBe(0);
  });

  it('edição com data de ontem → 422, data no banco inalterada', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    const before = await eventRow(id);
    const res = await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { startsAt: ONTEM() }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('A data de início precisa estar no futuro');
    expect((await eventRow(id)).starts_at.getTime()).toBe(before.starts_at.getTime());
  });
});

describe('AC-F02-3 — rascunho e publicação (R02)', () => {
  it('nasce draft com botão Publicar; publicar → published; republicar → 409', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    expect((await eventRow(id)).status).toBe('draft');
    let page = await a.get(`/org/events/${id}`);
    expect(page.text).toContain(`action="/org/events/${id}/publish"`);
    expect(page.text).toContain('Publicar');

    const pub = await a.post(`/org/events/${id}/publish`);
    expect(pub.status).toBe(302);
    expect(pub.headers.location).toBe(`/org/events/${id}`);
    const row = await eventRow(id);
    expect(row.status).toBe('published');
    expect(row.published_at).not.toBeNull();

    page = await a.get(`/org/events/${id}`);
    expect(page.text).toContain('Evento publicado');
    expect(page.text).toContain('publicado');
    expect(page.text).not.toContain(`/org/events/${id}/publish`);
    expect(page.text).not.toContain('>Publicar<');

    const again = await a.post(`/org/events/${id}/publish`);
    expect(again.status).toBe(409);
    expect(again.text).toContain('Só é possível publicar evento em rascunho');
    const after = await eventRow(id);
    expect(after.status).toBe('published');
    expect(after.published_at!.getTime()).toBe(row.published_at!.getTime());
  });

  it('editar evento publicado não volta a rascunho', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    await a.post(`/org/events/${id}/publish`).expect(302);
    await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { name: 'E1 editado' })).expect(302);
    expect(await eventRow(id)).toMatchObject({ status: 'published', name: 'E1 editado' });
  });

  it('evento cancelado: publicar → 409, editar → 409, página sem edição/publicar', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    await pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    const pub = await a.post(`/org/events/${id}/publish`);
    expect(pub.status).toBe(409);
    expect((await eventRow(id)).status).toBe('cancelled');

    const edit = await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { name: 'Outro', capacity: '9' }));
    expect(edit.status).toBe(409);
    expect(edit.text).toContain('Evento cancelado não pode ser editado');
    expect(await eventRow(id)).toMatchObject({ name: 'E1', capacity: 2, status: 'cancelled' });

    const page = await a.get(`/org/events/${id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('cancelado');
    expect(page.text).toContain('Evento cancelado');
    expect(page.text).not.toContain(`action="/org/events/${id}"`);
    expect(page.text).not.toContain('/publish');
    expect(page.text).not.toContain('name="capacity"');
  });
});

describe('AC-F02-4 — lotação x vagas ocupadas (R03, R05)', () => {
  it('reduzir abaixo de pending+confirmed → 422 e lotação mantida', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { capacity: '2' });
    await insertTicket(id, 'pending');
    await insertTicket(id, 'confirmed');
    const res = await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { capacity: '1' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('A lotação não pode ser menor que as vagas ocupadas (2)');
    expect((await eventRow(id)).capacity).toBe(2);
  });

  it('aumentar lotação e mudar preço → aceito; ingressos mantêm o próprio preço', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { capacity: '2' });
    const t1 = await insertTicket(id, 'pending');
    const t2 = await insertTicket(id, 'confirmed');
    const res = await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { capacity: '3', price: '150,00' }));
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/org/events/${id}`);
    expect(await eventRow(id)).toMatchObject({ capacity: 3, price_cents: 15000 });
    const { rows } = await pool.query('SELECT price_cents FROM tickets WHERE id = ANY($1)', [[t1, t2]]);
    expect(rows.map((r) => r.price_cents)).toEqual([10000, 10000]);
    const page = await a.get(`/org/events/${id}`);
    expect(page.text).toContain('Evento atualizado');
    expect(page.text).toContain('R$ 150,00');
  });

  it('manter lotação igual às ocupadas é aceito', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { capacity: '2' });
    await insertTicket(id, 'pending');
    await insertTicket(id, 'confirmed');
    await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { capacity: '2' })).expect(302);
  });

  it('declined, refunded e cancelled não ocupam vaga', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { capacity: '1' });
    await insertTicket(id, 'declined');
    await insertTicket(id, 'refunded');
    await insertTicket(id, 'cancelled');
    expect(await occupiedSeats(id)).toBe(0);
    await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { capacity: '1' })).expect(302);
  });

  it('occupiedSeats conta só pending+confirmed (também com client de transação)', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { capacity: '5' });
    for (const s of ['pending', 'confirmed', 'confirmed', 'declined', 'refunded']) await insertTicket(id, s);
    expect(await occupiedSeats(id)).toBe(3);
    expect(await withTx((c) => occupiedSeats(id, c))).toBe(3);
  });

  it('edição com campo inválido → 422 com valores enviados e nada alterado', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    const res = await a.post(`/org/events/${id}`).type('form').send(await editForm(id, { name: 'Novo nome', price: '0' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('Preço deve ser maior que zero');
    expect(res.text).toContain('value="Novo nome"');
    expect((await eventRow(id)).name).toBe('E1');
  });
});

describe('AC-F02-5 — página de gestão (R04)', () => {
  it('URL própria com dados, formulário de edição preenchido e botão publicar', async () => {
    const a = await agentFor('orgA');
    const fut = FUT();
    const id = await createEvent(a, { name: 'Noite <Jazz>', venue: 'Porão', capacity: '7', price: '1.234,56', startsAt: fut });
    const res = await a.get(`/org/events/${id}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Noite &lt;Jazz&gt;');
    expect(res.text).not.toContain('Noite <Jazz>');
    expect(res.text).toContain('R$ 1.234,56');
    expect(res.text).toContain(`<form class="stack" method="post" action="/org/events/${id}">`);
    expect(res.text).toContain('value="Noite &lt;Jazz&gt;"');
    expect(res.text).toContain(`value="${fut}"`);
    expect(res.text).toContain('value="Porão"');
    expect(res.text).toContain('value="7"');
    expect(res.text).toContain('value="1234,56"');
    expect(res.text).toContain('Publicar');
  });

  it('id inexistente → 404', async () => {
    const a = await agentFor('orgA');
    const res = await a.get('/org/events/evt_naoexiste');
    expect(res.status).toBe(404);
    expect(res.text).toContain('Página não encontrada');
  });
});

describe('AC-F02-6 — só o dono (R13)', () => {
  it('lista mostra só os eventos do organizador logado, com link Gerenciar', async () => {
    const a = await agentFor('orgA');
    const b = await agentFor('orgB');
    const idA = await createEvent(a, { name: 'Evento do A' });
    const idB = await createEvent(b, { name: 'Evento do B' });
    const listA = await a.get('/org/events');
    expect(listA.status).toBe(200);
    expect(listA.text).toContain('Evento do A');
    expect(listA.text).toContain(`href="/org/events/${idA}"`);
    expect(listA.text).toContain('Gerenciar');
    expect(listA.text).toContain('rascunho');
    expect(listA.text).toContain('href="/org/events/new"');
    expect(listA.text).not.toContain('Evento do B');
    expect(listA.text).not.toContain(idB);
    const listB = await b.get('/org/events');
    expect(listB.text).not.toContain('Evento do A');
    expect(listB.text).not.toContain(idA);
  });

  it('outro organizador: GET, POST editar e POST publicar → 404 sem dados, evento inalterado', async () => {
    const a = await agentFor('orgA');
    const b = await agentFor('orgB');
    const id = await createEvent(a, { name: 'E1', venue: 'Porão', price: '100,00', capacity: '2' });
    await insertTicket(id, 'confirmed');
    const before = await eventRow(id);
    const responses = [
      await b.get(`/org/events/${id}`),
      await b.post(`/org/events/${id}`).type('form').send(validForm({ name: 'Hack', capacity: '99' })),
      await b.post(`/org/events/${id}/publish`),
    ];
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.text).toContain('Página não encontrada');
      for (const leak of ['E1', 'Porão', '100,00', id]) expect(res.text).not.toContain(leak);
    }
    expect(await eventRow(id)).toEqual(before);
  });
});

describe('XF-01 — acesso por papel (F01 → F02)', () => {
  it('organizadores da seed entram e acessam /org/events', async () => {
    for (const who of ['orgA', 'orgB'] as const) {
      const res = await (await agentFor(who)).get('/org/events');
      expect(res.status).toBe(200);
      expect(res.text).toContain('Meus eventos');
    }
  });

  it('participante (seed e /signup) → 403 em /org/events e /org/events/:id, sem dados', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a, { name: 'E1', venue: 'Porão' });
    const p = await agentFor('participant');
    const fresh = (await createUserViaSignup()).agent;
    for (const agent of [p, fresh]) {
      for (const res of [
        await agent.get('/org/events'),
        await agent.get(`/org/events/${id}`),
        await agent.get('/org/events/new'),
        await agent.post(`/org/events/${id}/publish`),
      ]) {
        expect(res.status).toBe(403);
        expect(res.text).toContain('Acesso negado');
        expect(res.text).not.toContain('Porão');
      }
    }
    expect((await eventRow(id)).status).toBe('draft');
  });

  it('visitante → 302 /login', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    const anon = anonAgent();
    for (const url of ['/org/events', `/org/events/${id}`, '/org/events/new']) {
      const res = await anon.get(url);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(`/login?next=${encodeURIComponent(url)}`);
    }
    const post = await anon.post('/org/events/new').type('form').send(validForm());
    expect(post.status).toBe(302);
    expect(post.headers.location).toMatch(/^\/login/);
    expect(await countEvents()).toBe(1);
  });
});

describe('APIs para F03/F05/F06', () => {
  const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'test-section.ejs');

  afterEach(() => {
    unregisterManagementSection('t-b');
    unregisterManagementSection('t-a');
  });

  it('lockEvent: com e sem organizer_id; serializa transações concorrentes', async () => {
    const a = await agentFor('orgA');
    const id = await createEvent(a);
    const orgA = (await getUser('orgA')).id;
    const orgB = (await getUser('orgB')).id;
    expect((await withTx((c) => lockEvent(c, id)))?.id).toBe(id);
    expect((await withTx((c) => lockEvent(c, id, orgA)))?.id).toBe(id);
    expect(await withTx((c) => lockEvent(c, id, orgB))).toBeNull();
    expect(await withTx((c) => lockEvent(c, 'evt_naoexiste'))).toBeNull();

    // A segunda transação só obtém o lock depois que a primeira termina.
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const t1 = withTx(async (c) => {
      await lockEvent(c, id);
      order.push('t1-lock');
      await gate;
      order.push('t1-end');
    });
    await new Promise((r) => setTimeout(r, 50));
    const t2 = withTx(async (c) => {
      await lockEvent(c, id);
      order.push('t2-lock');
    });
    await new Promise((r) => setTimeout(r, 100));
    release();
    await Promise.all([t1, t2]);
    expect(order).toEqual(['t1-lock', 't1-end', 't2-lock']);
  });

  it('registerManagementSection + renderManagementPage: ordem, dados, sectionMessages e guarda', async () => {
    registerManagementSection({ key: 't-b', order: 20, view: FIXTURE, load: async () => ({ extra: 'B' }) });
    registerManagementSection({
      key: 't-a',
      order: 10,
      view: FIXTURE,
      load: async (event, req) => ({ extra: `A:${event.capacity}:${req.session.user?.role}` }),
    });
    expect(listSections().map((s) => s.key).filter((k) => k.startsWith('t-'))).toEqual(['t-a', 't-b']);

    // Rota "de outra feature" que re-renderiza a página com mensagem numa seção.
    const app = getApp();
    app.post(
      '/org/events/:id/test-action',
      requireRole('organizer'),
      loadOwnedEvent,
      asyncHandler(async (req, res) => {
        await renderManagementPage(req, res, ownedEvent(res), { sectionMessages: { 't-b': { message: 'Mensagem B' } } });
      }),
    );
    // createApp() já registrou o 404 e o handler de erro: move a rota nova para antes deles.
    const stack = (app as unknown as { _router: { stack: unknown[] } })._router.stack;
    const layer = stack.pop()!;
    stack.splice(stack.length - 2, 0, layer); // antes do 404 e do handler de erro

    const a = await agentFor('orgA');
    const id = await createEvent(a, { capacity: '4' });
    const page = await a.get(`/org/events/${id}`);
    expect(page.status).toBe(200);
    const iA = page.text.indexOf('data-section="t-a"');
    const iB = page.text.indexOf('data-section="t-b"');
    expect(iA).toBeGreaterThan(page.text.indexOf('event-details'));
    expect(iB).toBeGreaterThan(iA);
    expect(page.text).toContain('extra=A:4:organizer');
    expect(page.text).toContain('extra=B');
    expect(page.text).toContain('org.a@catraca.dev');
    expect(page.text).not.toContain('test-msg');

    const action = await a.post(`/org/events/${id}/test-action`);
    expect(action.status).toBe(200);
    expect(action.text).toContain('<p class="test-msg">Mensagem B</p>');

    const b = await agentFor('orgB');
    const denied = await b.post(`/org/events/${id}/test-action`);
    expect(denied.status).toBe(404);
    expect(denied.text).not.toContain('Seção de teste');
  });
});
