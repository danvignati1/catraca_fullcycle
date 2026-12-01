# Plano F01 — Fundação & harness

Branch: `feat/F01-fundacao`. Cada etapa termina com commit.

1. **Esqueleto Node**: `app/package.json` (express, ejs, express-session, connect-pg-simple, pg, bcryptjs, tsx, typescript, vitest, supertest, @types/*), `tsconfig.json`, `vitest.config.ts`, `app/Dockerfile`, `.dockerignore`, `.gitignore`. Rodar `npm install` dentro de container para gerar `package-lock.json`.
2. **Banco**: `pool.ts`, `migrate.ts`, `001_init.sql`, `seed.ts`, `config.ts`.
3. **App**: `server.ts`, `main.ts`, `routes.ts`, `/health`, layout, flash, páginas 404/403.
4. **Auth**: signup/login/logout, `requireAuth`, `requireRole`; views.
5. **Compose + scripts**: `docker-compose.yml`, `docker-compose.test.yml`, `scripts/up.sh|down.sh|reset.sh|gates.sh|check-docs.mjs`, `package.json` raiz; worker ocioso.
6. **Testes**: `test/setup.ts`, `helpers.ts`, `auth.test.ts` (signup, duplicado, login errado, logout, papéis 403/302, seed idempotente chamando `seed()` 2×), `health.test.ts`.
7. **Verificação local**: `npm run up` → curl `/health` e login; `npm run down` → `docker ps`; `npm run up` de novo; `npm run gates` verde.
