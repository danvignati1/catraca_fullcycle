import pg from 'pg';
import { config } from '../config';

// max ≥ 30: testes de concorrência disparam 30 compras simultâneas (R07).
export const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 40 });

pool.on('error', (err) => {
  console.error('[db] erro em conexão ociosa:', err.message);
});

export type DbClient = pg.PoolClient;

/** Executa fn numa transação (BEGIN/COMMIT, ROLLBACK em erro). */
export async function withTx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // conexão pode estar quebrada; o erro original é o que importa
    }
    throw err;
  } finally {
    client.release();
  }
}
