# Spec F01 — Fundação & harness

PRD: AC-F01-1..7, XF-01..03 (como provedora). Base: [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Objetivo
Entregar o esqueleto executável: containers, banco com schema completo, seed, autenticação com papéis, layout, harness de testes e gates. Nenhuma regra de evento/venda aqui.

## Decisões técnicas

### Containers (`docker-compose.yml`)
- `db`: `postgres:16-alpine`, volume nomeado `pgdata`, healthcheck `pg_isready`. Porta **não** publicada no host.
- `app`: build `./app`; comando `npx tsx src/main.ts` (migrate → seed → listen). Porta `${CATRACA_PORT:-3000}:3000`. Healthcheck `wget -qO- http://localhost:3000/health`. `depends_on: db (service_healthy)`.
- `worker`: mesma imagem; comando `npx tsx src/worker.ts`; `depends_on: app (service_healthy)` (garante migrations aplicadas). Em F01 o worker só loga "worker up" e fica em loop ocioso; F03 implementa o processamento.
- Nome do projeto: `name: catraca` no compose (sobrescrevível por `COMPOSE_PROJECT_NAME`).
- `app/Dockerfile`: `node:22-alpine`, `npm ci`, copia o código, `ENV TZ=America/Sao_Paulo` (instalar `tzdata`).

### Scripts (`scripts/*.sh`, `set -euo pipefail`) e `package.json` raiz
- `npm run up` → `scripts/up.sh`: `docker compose up -d --build --wait`; imprime `$WEB`. Falha (exit ≠ 0) se algum serviço não ficar saudável.
- `npm run down` → `scripts/down.sh`: `docker compose down --remove-orphans` (mantém o volume; a seed é idempotente).
- `npm run reset` → `docker compose down -v --remove-orphans` (apaga dados).
- `npm run gates` → `scripts/gates.sh`: `docker compose -f docker-compose.test.yml -p catraca-gates up --build --abort-on-container-exit --exit-code-from tests`, depois `down -v`; em seguida `node scripts/check-docs.mjs`. Exit code = falha de qualquer etapa.
- `docker-compose.test.yml`: `db-test` (postgres com `tmpfs`) + `tests` (mesma imagem, comando `npm run typecheck && npx vitest run`, `DATABASE_URL` apontando para `db-test`, `GATEWAY_TIME_SCALE=0.01`).
- `scripts/check-docs.mjs` (Node puro, sem deps): valida que `docs/state.json` existe, é JSON válido, e todo `latestReport` não nulo aponta para arquivo existente; e que cada arquivo em `docs/features/*/reports/*.md` rastreado pelo git aparece em exatamente 1 commit (`git log --format=%H -- <arquivo>`). Se `git` não estiver disponível, pula a segunda checagem com aviso.

### Banco
- `src/db/pool.ts`: `Pool` com `max: 40`; helper `withTx(fn)` (BEGIN/COMMIT/ROLLBACK).
- `src/db/migrate.ts`: aplica `migrations/*.sql` em ordem, registrando em `schema_migrations`; usa `pg_advisory_lock` para não correr em paralelo.
- `001_init.sql`: schema completo de ARCHITECTURE.md (users, events, tickets, payment_attempts, session do connect-pg-simple).
- `src/db/seed.ts`: `INSERT … ON CONFLICT (email) DO NOTHING` para:

| Conta | E-mail | Senha | Papel | Nome |
|---|---|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` | organizer | Organizadora A |
| Organizador B | `org.b@catraca.dev` | `catraca123` | organizer | Organizador B |
| Participante | `participante@catraca.dev` | `catraca123` | participant | Participante Seed |

### App
- `src/server.ts` exporta `createApp()`: `express.urlencoded`, `express.json`, sessão (`connect-pg-simple`, cookie `catraca.sid`, httpOnly, sameSite lax), flash simples (`req.session.flash`), `res.locals.currentUser`, view engine EJS (`src/views`), `routes.ts`, handlers 404/500.
- `src/routes.ts`: `registerRoutes(app)` monta `authRouter` (F01). Comentário marca onde F02–F06 adicionam as suas linhas.
- `GET /health` → `200 {"ok":true}` (testa `SELECT 1`).
- Auth (`src/auth/`):
  - `GET /signup` formulário (`name`, `email`, `password`); `POST /signup` valida (nome obrigatório, e-mail regex simples, senha ≥ 6), e-mail único (case-insensitive) → cria `participant`, loga e redireciona `/`. Erro: re-renderiza com mensagem e status 422.
  - `GET /login`, `POST /login` (`email`, `password`) → organizador vai para `/org/events`, participante para `/`. Erro: 401 com `E-mail ou senha inválidos`. Suporta `?next=` (somente caminhos relativos).
  - `POST /logout` → destrói sessão, redireciona `/`.
  - `requireAuth`: sem sessão → `302 /login?next=<url>`.
  - `requireRole(role)`: sem sessão → `302 /login`; papel diferente → 403 `Acesso negado`.
- Layout (`views/layout.ejs` via `express-ejs-layouts` ou include manual): cabeçalho com links "Vitrine" (`/`), e conforme sessão: "Entrar"/"Criar conta" | "Meus ingressos" (participante) | "Meus eventos" (`/org/events`, organizador) + nome + botão "Sair".
- `src/lib/`: `ids.ts` (`newId`, `newTicketCode`), `format.ts` (`formatBRL`, `formatDateTime`, `toIsoOffset`, `parseLocalDateTime`, `parsePriceToCents`, `STATUS_LABELS`), `validation.ts` (`isEmail`, `isCardNumber`).

### Harness de testes (`app/test/helpers.ts`)
`resetDb()` (TRUNCATE tickets, payment_attempts, events, session; recria seed), `seedUsers` (contas acima), `agentFor(role|email)` (supertest agent logado), `createUserViaSignup()`. Arquivo `test/setup.ts` roda migrations uma vez.

### AGENTS.md / CLAUDE.md
Criados pelo orquestrador antes de F01; F01 confere que os comandos documentados funcionam.

## Fora do escopo de F01
Eventos, vendas, gateway (só o container ocioso), API de parceiros.
