// Lógica do worker do gateway (F03, R08 / base de R11). Chamado em loop por src/worker.ts.
import { withTx } from '../db/pool';

export type ProcessResult = { processed: number; applied: number };

/** Processa UMA tentativa vencida numa transação curta; null se não houver nenhuma livre. */
async function processOne(): Promise<{ applied: boolean } | null> {
  return withTx(async (client) => {
    const { rows } = await client.query<{ id: string; ticket_id: string; outcome: 'approved' | 'declined' }>(
      `SELECT id, ticket_id, outcome FROM payment_attempts
        WHERE processed_at IS NULL AND due_at <= now()
        ORDER BY due_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1`,
    );
    const a = rows[0];
    if (!a) return null;
    const status = a.outcome === 'approved' ? 'confirmed' : 'declined';
    // Só ingresso `pending` muda: cancelado/estornado (F06) fica como está (R08/R11).
    const upd = await client.query(
      `UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`,
      [a.ticket_id, status],
    );
    await client.query('UPDATE payment_attempts SET processed_at = now() WHERE id = $1', [a.id]);
    return { applied: (upd.rowCount ?? 0) > 0 };
  });
}

/**
 * Processa até `limit` tentativas vencidas (`due_at <= now()`, `processed_at IS NULL`), em ordem de
 * `due_at`, com `FOR UPDATE SKIP LOCKED` (seguro com vários workers). Cada tentativa vai numa transação
 * própria: o worker nunca segura dois ingressos ao mesmo tempo, então não entra em deadlock com o
 * cancelamento (F06), que trava o evento e atualiza vários ingressos.
 */
export async function processDueAttempts(limit = 50): Promise<ProcessResult> {
  let processed = 0;
  let applied = 0;
  while (processed < limit) {
    const r = await processOne();
    if (!r) break;
    processed += 1;
    if (r.applied) applied += 1;
  }
  return { processed, applied };
}
