# Arquitetura — Catraca

Decisões transversais. As specs de cada feature (`docs/features/Fxx-*/spec.md`) referenciam este arquivo e não o contradizem; mudanças aqui exigem atualizar as specs afetadas.

## Stack

- **Node 22 + TypeScript** (executado com `tsx`, sem etapa de build), **Express 4**, views **EJS** renderizadas no servidor (formulários HTML puros, sem JS no cliente).
- **PostgreSQL 16** via `pg` (SQL puro, sem ORM).
- Sessão: `express-session` + `connect-pg-simple` (tabela `session`). Senha: `bcryptjs`.
- Testes: **Vitest** + **supertest** contra Postgres real.
- Tudo roda em containers; o host só precisa de Docker, Git e Node (para `npm run`, que só chama scripts shell).

## Layout do repositório

```
package.json                 # só scripts: up, down, gates, reset, burst, flow
docker-compose.yml           # db, app, worker
docker-compose.test.yml      # db-test (tmpfs) + runner de testes
scripts/                     # up.sh down.sh gates.sh reset.sh burst.sh evaluator-flow.sh check-docs.mjs
app/
  Dockerfile
  package.json tsconfig.json vitest.config.ts
  src/
    config.ts                # env vars com defaults
    server.ts                # createApp(): Express app (sem listen)
    main.ts                  # migrate → seed → listen
    worker.ts                # loop do gateway (F03)
    routes.ts                # registra o router de cada feature
    db/ pool.ts migrate.ts seed.ts migrations/*.sql
    lib/ ids.ts format.ts validation.ts http.ts
    auth/                    # F01
    events/                  # F02 (inclui managementRegistry.ts)
    sales/                   # F03 (purchaseService, gateway, worker logic, vitrine, my tickets)
    partner/                 # F04
    checkin/                 # F05 (check-in + painel)
    cancel/                  # F06
    views/                   # layout.ejs, partials/, auth/, org/, public/, my/
  test/
    helpers.ts               # resetDb, createUser, login, createEvent, buy...
    *.test.ts
docs/                        # PRD, ARCHITECTURE, features/, state.json, integration/
```

Cada feature fica na sua pasta em `app/src/<feature>/` e adiciona **uma linha** em `routes.ts` (ponto de conflito esperado e trivial).

## Variáveis de ambiente (`app/src/config.ts`)

| Variável | Default | Uso |
|---|---|---|
| `DATABASE_URL` | `postgres://catraca:catraca@db:5432/catraca` | conexão |
| `PORT` | `3000` | porta interna do app |
| `CATRACA_PORT` | `3000` | porta publicada no host (compose) |
| `SESSION_SECRET` | `catraca-dev-secret` | sessão |
| `PARTNER_API_KEY` | `catraca-partner-key` | API de parceiros |
| `GATEWAY_TIME_SCALE` | `1` | multiplica os atrasos do gateway (testes usam `0.001`–`0.05`) |
| `WORKER_POLL_MS` | `250` | intervalo do worker |
| `TZ` | `America/Sao_Paulo` | fuso dos containers |

Worktrees paralelas: `CATRACA_PORT=3101 COMPOSE_PROJECT_NAME=catraca-f04 npm run up`.

## Modelo de dados (migration `001_init.sql`, criada em F01, completa)

```sql
users(id text pk, name text, email text unique /* lower */, password_hash text,
      role text check (role in ('participant','organizer')), created_at timestamptz)
events(id text pk, organizer_id text fk users, name text, venue text, starts_at timestamptz,
       capacity int check (capacity >= 1), price_cents int check (price_cents > 0),
       status text check (status in ('draft','published','cancelled')) default 'draft',
       created_at, updated_at, published_at, cancelled_at)
tickets(id text pk, event_id text fk events, user_id text null fk users, buyer_email text,
        code text unique, status text check (status in ('pending','confirmed','declined','cancelled','refunded')),
        price_cents int, channel text check (channel in ('web','partner')), card_last4 text,
        checked_in_at timestamptz null, created_at, updated_at)
  index (event_id, status)
payment_attempts(id bigserial pk, ticket_id text unique fk tickets,
                 outcome text check (outcome in ('approved','declined')),
                 due_at timestamptz, processed_at timestamptz null)
  index (due_at) where processed_at is null
session(...)  -- connect-pg-simple
```

Migrations são arquivos SQL numerados aplicados em ordem; tabela `schema_migrations` registra os aplicados. Novas migrations só se estritamente necessárias (`00N_<feature>.sql`).

## Convenções

- **IDs**: `usr_`, `evt_`, `tkt_` + 10 caracteres `[a-z0-9]` (`newId(prefix)`). **Código do ingresso**: 8 caracteres `[A-Z0-9]` sem ambíguos, UNIQUE (retry em colisão).
- **Dinheiro**: centavos inteiros no banco/API; formulário aceita `100`, `100,00` ou `100.00`; exibição `R$ 1.234,56` (`formatBRL`).
- **Datas**: `starts_at` em `timestamptz`; formulário `datetime-local` interpretado em `America/Sao_Paulo` (UTC−03:00 fixo, sem horário de verão); API emite ISO com offset `-03:00` (ex.: `2026-12-05T21:00:00-03:00`).
- **Status**: rótulos da UI em `STATUS_LABELS` (`pending→pendente`, …) — fonte única em `app/src/lib/format.ts`.
- **Erros de página**: 404 renderiza `Página não encontrada` sem dados do recurso; 403 renderiza `Acesso negado`.
- **Flash**: mensagens de sucesso/erro via sessão, exibidas no layout com `class="flash flash-<tipo>"`.
- Mensagens exigidas pelo brief aparecem **literais** no HTML: `Ingressos esgotados`, `Ingresso inválido para este evento`, `Evento cancelado`, `Ingresso não confirmado`, `Ingresso já utilizado`, `Entrada liberada`.

## Rotas (visão geral)

| Rota | Feature | Acesso |
|---|---|---|
| `GET /health` | F01 | público |
| `GET/POST /signup`, `GET/POST /login`, `POST /logout` | F01 | público |
| `GET /org/events`, `GET/POST /org/events/new`, `GET/POST /org/events/:id`, `POST /org/events/:id/publish` | F02 | organizador dono |
| `GET /`, `GET /events/:id`, `POST /events/:id/purchase`, `GET /my/tickets` | F03 | vitrine pública; compra e ingressos: participante |
| `/api/partner/*` | F04 | `X-Api-Key` |
| `POST /org/events/:id/checkin` (+ seções na gestão) | F05 | organizador dono |
| `POST /org/events/:id/cancel` | F06 | organizador dono |

## Concorrência (R07)

`purchaseService.purchase` abre transação, executa `SELECT * FROM events WHERE id=$1 FOR UPDATE`, valida status, conta `pending+confirmed` e só insere se houver vaga. Toda operação que muda lotação/status do evento (editar, publicar, cancelar) pega o mesmo lock. O worker, ao recusar, só muda o ingresso (libera vaga; não precisa do lock do evento, pois reduzir ocupadas nunca viola a lotação).

## Gateway assíncrono

`gateway.decide(cardNumber)` → `{outcome, delayMs}` (tabela do brief, delay aleatório no intervalo × `GATEWAY_TIME_SCALE`). A compra grava `payment_attempts.due_at = now() + delay` na mesma transação. O worker (`app/src/worker.ts`, container próprio) a cada `WORKER_POLL_MS` processa tentativas vencidas com `FOR UPDATE SKIP LOCKED` e executa `UPDATE tickets SET status=$s WHERE id=$id AND status='pending'`, marcando `processed_at`. A condição `status='pending'` garante que resposta tardia não altera cancelado/estornado (R11).

## Testes

- `npm run gates` → `docker compose -f docker-compose.test.yml run --rm tests` (typecheck `tsc --noEmit` + `vitest run`) e `node scripts/check-docs.mjs`.
- Testes usam `createApp()` + supertest; `resetDb()` faz `TRUNCATE` entre testes; o worker é exercitado chamando `processDueAttempts()` ou com `GATEWAY_TIME_SCALE` pequeno.
- Testes de concorrência usam `Promise.all` com 30 chamadas reais (pool ≥ 30 conexões).
