// F04 — API de parceiros (AC-F04-1..6, XF-03, XF-05, XF-06).
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { isValidPartnerKey, partnerAuth } from '../src/partner/auth';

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
