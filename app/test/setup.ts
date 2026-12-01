// globalSetup do Vitest: aplica as migrations uma única vez antes de todos os arquivos de teste.
import { migrate } from '../src/db/migrate';
import { pool } from '../src/db/pool';

export default async function setup(): Promise<void> {
  await migrate();
  await pool.end();
}
