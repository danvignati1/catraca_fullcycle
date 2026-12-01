import { beforeEach, describe, expect, it } from 'vitest';
import { anonAgent, resetDb } from './helpers';

describe('health e páginas base', () => {
  beforeEach(resetDb);

  it('GET /health → 200 {"ok":true}', async () => {
    const res = await anonAgent().get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('GET / responde 200 com o layout (navegação de visitante)', async () => {
    const res = await anonAgent().get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Vitrine');
    expect(res.text).toContain('Entrar');
    expect(res.text).toContain('Criar conta');
    expect(res.text).not.toContain('Sair');
  });

  it('rota inexistente → 404 "Página não encontrada"', async () => {
    const res = await anonAgent().get('/nao-existe/abc123');
    expect(res.status).toBe(404);
    expect(res.text).toContain('Página não encontrada');
    expect(res.text).not.toContain('abc123');
  });
});
