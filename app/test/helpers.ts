// Harness de testes reutilizável por todas as features.
//
//   beforeEach(resetDb);
//   const org = await agentFor('orgA');            // supertest agent logado
//   const p = await createUserViaSignup();         // participante novo, já logado
//   await p.agent.get('/my/tickets').expect(200);
//   const ev = await createPublishedEvent({ capacity: 2 });   // F03
//   const t = await buyTicket(ev.id, { cardNumber: CARDS.declineFast });
//   await settlePayments([t.id]);                   // gateway responde já (processDueAttempts)
import type { Express } from 'express';
import request from 'supertest';
import { pool } from '../src/db/pool';
import { seed, SEED_PASSWORD, SEED_USERS, type SeedUserKey } from '../src/db/seed';
import type { EventRow } from '../src/events/service';
import { newId } from '../src/lib/ids';
import { processDueAttempts } from '../src/sales/gatewayWorker';
import { purchase } from '../src/sales/purchaseService';
import type { TicketChannel, TicketRow } from '../src/sales/ticketService';
import { createApp } from '../src/server';

export type Agent = ReturnType<typeof request.agent>;

let appInstance: Express | undefined;

/** App Express compartilhado pelo arquivo de teste (createApp() memoizado). */
export function getApp(): Express {
  appInstance ??= createApp();
  return appInstance;
}

/** Limpa todas as tabelas de dados e recria as contas da seed. Use em beforeEach. */
export async function resetDb(): Promise<void> {
  await pool.query('TRUNCATE payment_attempts, tickets, events, session, users RESTART IDENTITY CASCADE');
  await seed();
}

/** Contas da seed com senha (`catraca123`). */
export const seedUsers: Record<SeedUserKey, { email: string; name: string; role: string; password: string }> = {
  orgA: { ...SEED_USERS.orgA, password: SEED_PASSWORD },
  orgB: { ...SEED_USERS.orgB, password: SEED_PASSWORD },
  participant: { ...SEED_USERS.participant, password: SEED_PASSWORD },
};

export type UserRow = { id: string; name: string; email: string; role: 'participant' | 'organizer' };

/** Linha de `users` por e-mail (ou chave da seed). Lança se não existir. */
export async function getUser(who: SeedUserKey | string): Promise<UserRow> {
  const email = who in seedUsers ? seedUsers[who as SeedUserKey].email : who.toLowerCase();
  const { rows } = await pool.query<UserRow>('SELECT id, name, email, role FROM users WHERE email = $1', [email]);
  if (!rows[0]) throw new Error(`usuário não encontrado: ${email}`);
  return rows[0];
}

/** Faz login com o agent (POST /login) e falha se não vier 302. */
export async function login(agent: Agent, email: string, password: string = SEED_PASSWORD) {
  const res = await agent.post('/login').type('form').send({ email, password });
  if (res.status !== 302) throw new Error(`login de ${email} falhou: HTTP ${res.status}`);
  return res;
}

/** Agent anônimo (sem sessão). */
export function anonAgent(): Agent {
  return request.agent(getApp());
}

/**
 * Agent logado. `who`: 'orgA' | 'orgB' | 'participant' (seed), 'organizer' (= orgA)
 * ou um e-mail qualquer (com `password`, default `catraca123`).
 */
export async function agentFor(
  who: SeedUserKey | 'organizer' | string,
  password: string = SEED_PASSWORD,
): Promise<Agent> {
  const key = who === 'organizer' ? 'orgA' : who;
  const email = key in seedUsers ? seedUsers[key as SeedUserKey].email : key;
  const agent = request.agent(getApp());
  await login(agent, email, password);
  return agent;
}

let counter = 0;
/** E-mail único por chamada (para signups em testes). */
export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}.${Date.now().toString(36)}${counter}@ex.com`;
}

/** Cria um participante via POST /signup; devolve o agent já logado e os dados do usuário. */
export async function createUserViaSignup(
  overrides: Partial<{ name: string; email: string; password: string }> = {},
): Promise<{ agent: Agent; id: string; name: string; email: string; password: string }> {
  const name = overrides.name ?? 'Participante Teste';
  const email = (overrides.email ?? uniqueEmail('participante')).toLowerCase();
  const password = overrides.password ?? 'segredo1';
  const agent = request.agent(getApp());
  const res = await agent.post('/signup').type('form').send({ name, email, password });
  if (res.status !== 302) throw new Error(`signup de ${email} falhou: HTTP ${res.status}`);
  const user = await getUser(email);
  return { agent, id: user.id, name, email, password };
}

// ── F03: eventos, compras e gateway ─────────────────────────────────────────────────────────────

export type EventOverrides = Partial<{
  organizer: SeedUserKey | string; // chave da seed ou e-mail (default orgA)
  name: string;
  venue: string;
  startsAt: Date; // default: daqui a 30 dias
  capacity: number; // default 5
  priceCents: number; // default 10000
  status: 'draft' | 'published' | 'cancelled'; // default 'published'
}>;

/** Insere um evento direto no banco (sem passar pela UI de F02). Default: publicado, lotação 5, R$ 100,00, de orgA. */
export async function createEventRow(o: EventOverrides = {}): Promise<EventRow> {
  const org = await getUser(o.organizer ?? 'orgA');
  const status = o.status ?? 'published';
  const { rows } = await pool.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status, published_at, cancelled_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
             CASE WHEN $8 <> 'draft' THEN now() END, CASE WHEN $8 = 'cancelled' THEN now() END)
     RETURNING *`,
    [
      newId('evt'),
      org.id,
      o.name ?? 'Evento Teste',
      o.venue ?? 'Porão',
      o.startsAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      o.capacity ?? 5,
      o.priceCents ?? 10000,
      status,
    ],
  );
  return rows[0];
}

/** Atalho: evento publicado (`createEventRow` com status published). */
export function createPublishedEvent(o: Omit<EventOverrides, 'status'> = {}): Promise<EventRow> {
  return createEventRow({ ...o, status: 'published' });
}

/** Cartões do gateway simulado (tabela do brief). */
export const CARDS = {
  approveFast: '4000000000000001',
  declineFast: '4000000000000002',
  approveSlow: '4000000000000003',
  declineSlow: '4000000000000004',
  other: '4000000000009999',
} as const;

/**
 * Compra via `purchaseService.purchase` e devolve o ticket `pending`; lança se não der certo.
 * Default: cartão `…0001`, canal `partner` sem usuário (passe `userId` + `channel:'web'` para simular a vitrine).
 */
export async function buyTicket(
  eventId: string,
  o: Partial<{ cardNumber: string; buyerEmail: string; userId: string; channel: TicketChannel }> = {},
): Promise<TicketRow> {
  const r = await purchase({
    eventId,
    cardNumber: o.cardNumber ?? CARDS.approveFast,
    buyerEmail: o.buyerEmail ?? 'comprador@ex.com',
    channel: o.channel ?? (o.userId ? 'web' : 'partner'),
    userId: o.userId,
  });
  if (!r.ok) throw new Error(`buyTicket(${eventId}) falhou: ${r.error}`);
  return r.ticket;
}

/**
 * Faz o gateway "responder agora": antecipa `due_at` das tentativas pendentes (todas, ou só dos
 * tickets informados) e roda `processDueAttempts()`. Não espera tempo real.
 */
export async function settlePayments(ticketIds?: string[]): Promise<{ processed: number; applied: number }> {
  if (ticketIds) {
    await pool.query('UPDATE payment_attempts SET due_at = now() WHERE processed_at IS NULL AND ticket_id = ANY($1)', [
      ticketIds,
    ]);
  } else {
    await pool.query('UPDATE payment_attempts SET due_at = now() WHERE processed_at IS NULL');
  }
  let processed = 0;
  let applied = 0;
  for (;;) {
    const r = await processDueAttempts(50);
    processed += r.processed;
    applied += r.applied;
    if (r.processed < 50) break;
  }
  return { processed, applied };
}

/** Compra (como `buyTicket`) e já aplica a resposta do gateway (`…0001` → confirmed). */
export async function buyConfirmedTicket(
  eventId: string,
  o: Parameters<typeof buyTicket>[1] = {},
): Promise<TicketRow> {
  const t = await buyTicket(eventId, { cardNumber: CARDS.approveFast, ...o });
  await settlePayments([t.id]);
  return (await ticketRow(t.id))!;
}

/** Linha atual de `tickets` (ou null). */
export async function ticketRow(id: string): Promise<TicketRow | null> {
  const { rows } = await pool.query<TicketRow>('SELECT * FROM tickets WHERE id = $1', [id]);
  return rows[0] ?? null;
}

/** Contagem de ingressos por status de um evento. */
export async function ticketCounts(eventId: string): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ status: string; n: number }>(
    'SELECT status, count(*)::int AS n FROM tickets WHERE event_id = $1 GROUP BY status',
    [eventId],
  );
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export { pool, SEED_PASSWORD };
