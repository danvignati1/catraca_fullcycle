import { beforeEach, describe, expect, it } from 'vitest';
import {
  agentFor,
  anonAgent,
  createUserViaSignup,
  getUser,
  pool,
  resetDb,
  seedUsers,
  uniqueEmail,
} from './helpers';

async function countUsers(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
  return rows[0].n;
}

describe('cadastro (signup)', () => {
  beforeEach(resetDb);

  it('formulário não oferece escolha de papel', async () => {
    const res = await anonAgent().get('/signup');
    expect(res.status).toBe(200);
    expect(res.text).toContain('name="name"');
    expect(res.text).toContain('name="email"');
    expect(res.text).toContain('name="password"');
    expect(res.text).not.toMatch(/name="role"/);
    expect(res.text.toLowerCase()).not.toContain('organizador');
  });

  it('cria participante, loga e redireciona para /', async () => {
    const agent = anonAgent();
    const email = uniqueEmail('ana');
    const res = await agent.post('/signup').type('form').send({ name: 'Ana', email, password: 'segredo1' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');

    const home = await agent.get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain('Sair');
    expect(home.text).toContain('Ana');
    expect(home.text).toContain('Meus ingressos');

    const user = await getUser(email);
    expect(user.role).toBe('participant');
    expect(user.id).toMatch(/^usr_[a-z0-9]{10}$/);
  });

  it('ignora tentativa de escolher papel: sempre participant', async () => {
    const email = uniqueEmail('esperto');
    await anonAgent()
      .post('/signup')
      .type('form')
      .send({ name: 'Esperto', email, password: 'segredo1', role: 'organizer' })
      .expect(302);
    expect((await getUser(email)).role).toBe('participant');
  });

  it('e-mail duplicado (case-insensitive) → 422 com mensagem, sem novo usuário', async () => {
    const { email } = await createUserViaSignup();
    const before = await countUsers();
    const res = await anonAgent()
      .post('/signup')
      .type('form')
      .send({ name: 'Outra', email: email.toUpperCase(), password: 'segredo1' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('E-mail já cadastrado');
    expect(await countUsers()).toBe(before);
  });

  it('e-mail da seed não pode ser reutilizado', async () => {
    const res = await anonAgent()
      .post('/signup')
      .type('form')
      .send({ name: 'X', email: seedUsers.orgA.email, password: 'segredo1' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('E-mail já cadastrado');
  });

  it('e-mail mal formado → 422 com mensagem, sem novo usuário', async () => {
    const before = await countUsers();
    const res = await anonAgent()
      .post('/signup')
      .type('form')
      .send({ name: 'Ana', email: 'invalido', password: 'segredo1' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('E-mail inválido');
    expect(await countUsers()).toBe(before);
  });

  it('nome vazio e senha curta → 422 com mensagens', async () => {
    const res = await anonAgent()
      .post('/signup')
      .type('form')
      .send({ name: '  ', email: uniqueEmail(), password: '123' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Informe o nome');
    expect(res.text).toContain('A senha precisa ter pelo menos 6 caracteres');
  });
});

describe('login e logout', () => {
  beforeEach(resetDb);

  it.each([
    ['orgA', '/org/events'],
    ['orgB', '/org/events'],
    ['participant', '/'],
  ] as const)('conta da seed %s entra e vai para %s', async (key, target) => {
    const res = await anonAgent()
      .post('/login')
      .type('form')
      .send({ email: seedUsers[key].email, password: 'catraca123' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(target);
  });

  it('senha errada → 401 "E-mail ou senha inválidos"', async () => {
    const res = await anonAgent()
      .post('/login')
      .type('form')
      .send({ email: seedUsers.orgA.email, password: 'errada' });
    expect(res.status).toBe(401);
    expect(res.text).toContain('E-mail ou senha inválidos');
  });

  it('e-mail inexistente → 401 com a mesma mensagem', async () => {
    const res = await anonAgent()
      .post('/login')
      .type('form')
      .send({ email: 'ninguem@ex.com', password: 'catraca123' });
    expect(res.status).toBe(401);
    expect(res.text).toContain('E-mail ou senha inválidos');
  });

  it('login aceita e-mail com maiúsculas/espaços', async () => {
    const res = await anonAgent()
      .post('/login')
      .type('form')
      .send({ email: '  ORG.A@catraca.dev ', password: 'catraca123' });
    expect(res.status).toBe(302);
  });

  it('respeita ?next= relativo e ignora URL absoluta', async () => {
    const ok = await anonAgent()
      .post('/login?next=%2Fmy%2Ftickets')
      .type('form')
      .send({ email: seedUsers.participant.email, password: 'catraca123' });
    expect(ok.headers.location).toBe('/my/tickets');

    const viaBody = await anonAgent()
      .post('/login')
      .type('form')
      .send({ email: seedUsers.participant.email, password: 'catraca123', next: '/my/tickets' });
    expect(viaBody.headers.location).toBe('/my/tickets');

    const evil = await anonAgent()
      .post('/login?next=https%3A%2F%2Fevil.com')
      .type('form')
      .send({ email: seedUsers.participant.email, password: 'catraca123' });
    expect(evil.headers.location).toBe('/');

    const evil2 = await anonAgent()
      .post('/login?next=%2F%2Fevil.com')
      .type('form')
      .send({ email: seedUsers.participant.email, password: 'catraca123' });
    expect(evil2.headers.location).toBe('/');
  });

  it('GET /login?next= leva o next no formulário', async () => {
    const res = await anonAgent().get('/login?next=%2Fevents%2Fevt_abc');
    expect(res.status).toBe(200);
    expect(res.text).toContain('name="next" value="/events/evt_abc"');
  });

  it('cookie de sessão é catraca.sid, httpOnly', async () => {
    const res = await anonAgent()
      .post('/login')
      .type('form')
      .send({ email: seedUsers.orgA.email, password: 'catraca123' });
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join(';');
    expect(cookie).toContain('catraca.sid=');
    expect(cookie).toContain('HttpOnly');
  });

  it('organizador logado vê "Meus eventos", nome e "Sair"', async () => {
    const org = await agentFor('orgA');
    const res = await org.get('/');
    expect(res.text).toContain('Meus eventos');
    expect(res.text).toContain('Organizadora A');
    expect(res.text).toContain('Sair');
    expect(res.text).not.toContain('Meus ingressos');
  });

  it('POST /logout encerra a sessão e redireciona para /', async () => {
    const { agent } = await createUserViaSignup();
    const res = await agent.post('/logout');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');

    const home = await agent.get('/');
    expect(home.text).toContain('Entrar');
    expect(home.text).not.toContain('Sair');

    const mine = await agent.get('/my/tickets');
    expect(mine.status).toBe(302);
    expect(mine.headers.location).toMatch(/^\/login/);
  });
});

describe('papéis (requireRole) — base de R13', () => {
  beforeEach(resetDb);

  it('visitante em /org/events → 302 /login?next=/org/events', async () => {
    const res = await anonAgent().get('/org/events');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login?next=%2Forg%2Fevents');
  });

  it('participante da seed em /org/events → 403 "Acesso negado"', async () => {
    const p = await agentFor('participant');
    const res = await p.get('/org/events');
    expect(res.status).toBe(403);
    expect(res.text).toContain('Acesso negado');
  });

  it('participante criado por /signup em /org/events → 403', async () => {
    const { agent } = await createUserViaSignup();
    const res = await agent.get('/org/events');
    expect(res.status).toBe(403);
    expect(res.text).toContain('Acesso negado');
  });

  it('organizador em /org/events → 200; em /my/tickets → 403', async () => {
    const org = await agentFor('organizer');
    expect((await org.get('/org/events')).status).toBe(200);
    expect((await org.get('/my/tickets')).status).toBe(403);
  });

  it('visitante em /my/tickets → 302 /login?next=…', async () => {
    const res = await anonAgent().get('/my/tickets');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login?next=%2Fmy%2Ftickets');
  });
});
