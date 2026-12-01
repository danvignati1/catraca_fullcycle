import { beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import { pool, resetDb } from './helpers';

describe('seed e migrations', () => {
  beforeEach(resetDb);

  it('seed cria 2 organizadores e 1 participante; rodar 2× não duplica nem falha', async () => {
    await seed();
    await seed();
    const { rows } = await pool.query<{ role: string; n: number }>(
      'SELECT role, count(*)::int AS n FROM users GROUP BY role ORDER BY role',
    );
    expect(rows).toEqual([
      { role: 'organizer', n: 2 },
      { role: 'participant', n: 1 },
    ]);
  });

  it('contas da seed têm nomes, papéis e senha catraca123', async () => {
    const { rows } = await pool.query<{ email: string; name: string; role: string; password_hash: string }>(
      'SELECT email, name, role, password_hash FROM users ORDER BY email',
    );
    expect(rows.map((r) => [r.email, r.name, r.role])).toEqual([
      ['org.a@catraca.dev', 'Organizadora A', 'organizer'],
      ['org.b@catraca.dev', 'Organizador B', 'organizer'],
      ['participante@catraca.dev', 'Participante Seed', 'participant'],
    ]);
    for (const r of rows) expect(await bcrypt.compare('catraca123', r.password_hash)).toBe(true);
  });

  it('migrate() é idempotente e registra 001_init.sql', async () => {
    expect(await migrate()).toEqual([]);
    const { rows } = await pool.query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name');
    expect(rows.map((r) => r.name)).toContain('001_init.sql');
  });

  it('schema completo: tabelas e colunas usadas pelas features futuras existem', async () => {
    const { rows } = await pool.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name IN ('users','events','tickets','payment_attempts','session')`,
    );
    const cols = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));
    for (const c of [
      'users.id', 'users.name', 'users.email', 'users.password_hash', 'users.role', 'users.created_at',
      'events.id', 'events.organizer_id', 'events.name', 'events.venue', 'events.starts_at', 'events.capacity',
      'events.price_cents', 'events.status', 'events.created_at', 'events.updated_at', 'events.published_at',
      'events.cancelled_at',
      'tickets.id', 'tickets.event_id', 'tickets.user_id', 'tickets.buyer_email', 'tickets.code', 'tickets.status',
      'tickets.price_cents', 'tickets.channel', 'tickets.card_last4', 'tickets.checked_in_at', 'tickets.created_at',
      'tickets.updated_at',
      'payment_attempts.id', 'payment_attempts.ticket_id', 'payment_attempts.outcome', 'payment_attempts.due_at',
      'payment_attempts.processed_at',
      'session.sid', 'session.sess', 'session.expire',
    ]) {
      expect(cols, c).toContain(c);
    }
  });

  it('constraints: lotação ≥ 1, preço > 0 e status válidos', async () => {
    const org = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = 'org.a@catraca.dev'")).rows[0];
    const insert = (capacity: number, price: number, status = 'draft') =>
      pool.query(
        `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status)
         VALUES ('evt_' || substr(md5(random()::text), 1, 10), $1, 'E', 'L', now() + interval '1 day', $2, $3, $4)`,
        [org.id, capacity, price, status],
      );
    await expect(insert(0, 100)).rejects.toThrow();
    await expect(insert(1, 0)).rejects.toThrow();
    await expect(insert(1, 100, 'outro')).rejects.toThrow();
    await expect(insert(1, 100)).resolves.toBeTruthy();
  });
});
