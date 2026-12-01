import { defineConfig } from 'vitest/config';

// Todos os arquivos de teste compartilham o mesmo Postgres de teste e usam
// resetDb() (TRUNCATE), por isso rodam em sequência (sem paralelismo entre arquivos).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
