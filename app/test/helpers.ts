// Harness de testes reutilizável por todas as features.
//
//   beforeEach(resetDb);
//   const org = await agentFor('orgA');            // supertest agent logado
//   const p = await createUserViaSignup();         // participante novo, já logado
//   await p.agent.get('/my/tickets').expect(200);
import type { Express } from 'express';
import request from 'supertest';
import { pool } from '../src/db/pool';
import { seed, SEED_PASSWORD, SEED_USERS, type SeedUserKey } from '../src/db/seed';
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

export { pool, SEED_PASSWORD };
