import bcrypt from 'bcryptjs';
import type pg from 'pg';
import { newId } from '../lib/ids';
import { pool } from './pool';

export const SEED_PASSWORD = 'catraca123';

export const SEED_USERS = {
  orgA: { email: 'org.a@catraca.dev', name: 'Organizadora A', role: 'organizer' },
  orgB: { email: 'org.b@catraca.dev', name: 'Organizador B', role: 'organizer' },
  participant: { email: 'participante@catraca.dev', name: 'Participante Seed', role: 'participant' },
} as const;

export type SeedUserKey = keyof typeof SEED_USERS;

let cachedHash: Promise<string> | undefined;
function seedHash(): Promise<string> {
  cachedHash ??= bcrypt.hash(SEED_PASSWORD, 10);
  return cachedHash;
}

/** Idempotente: INSERT … ON CONFLICT (email) DO NOTHING. */
export async function seed(db: pg.Pool | pg.PoolClient = pool): Promise<void> {
  const hash = await seedHash();
  for (const u of Object.values(SEED_USERS)) {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [newId('usr'), u.name, u.email, hash, u.role],
    );
  }
}
