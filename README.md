# Catraca

Venda de ingressos para pequenos eventos. MVP construído em modo agente com SDD: brief → PRD → spec/plano/contrato por feature → implementação por agentes em waves (uma delas em paralelo) → avaliação independente por feature → fluxo do avaliador na `main`.

## Como rodar

**Pré-requisitos:** Linux ou macOS com Docker (com Compose v2), Git e Node.js LTS. Nada mais: banco, app, worker e testes rodam em containers. Não precisa de `.env` nem de chave de pagamento (o gateway é simulado).

| Ação | Comando |
|---|---|
| Subir tudo (Postgres + app + worker, migrations e seed) | `npm run up` |
| Derrubar tudo que a subida iniciou | `npm run down` |
| Rodar os gates (typecheck + testes automatizados + checagem de docs) | `npm run gates` |
| Derrubar e apagar os dados | `npm run reset` |
| Rajada de 30 compras simultâneas num evento (passo 15) | `npm run burst -- <eventId> [n]` |
| Fluxo do avaliador automatizado (passos 2–16, com o produto no ar) | `npm run flow` |

`npm run up` funciona a partir de um clone limpo, sem nenhum passo antes (nem `npm install`): ele constrói a imagem, sobe os containers, aplica as migrations e roda a seed (idempotente). Termina quando tudo está saudável.

Para rodar outra instância em paralelo: `CATRACA_PORT=3101 COMPOSE_PROJECT_NAME=catraca-x npm run up` (e o mesmo no `down`).

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas em `/api/partner/...`) |

## Credenciais (seed)

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`$KEY`, header `X-Api-Key`) | `catraca-partner-key` | |

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Porta de entrada dos agentes | [AGENTS.md](AGENTS.md) (o [CLAUDE.md](CLAUDE.md) aponta para ele) |
| PRD (features, provides/consumes, grafo, waves, critérios AC/XF/INT, fora de escopo) | [docs/PRD.md](docs/PRD.md) |
| Arquitetura e convenções | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Plano de ação | [docs/PLANO.md](docs/PLANO.md) |
| Protocolo do avaliador | [docs/EVALUATION.md](docs/EVALUATION.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| F01 — Fundação & harness | [docs/features/F01-fundacao/](docs/features/F01-fundacao/) — [spec](docs/features/F01-fundacao/spec.md), [plano](docs/features/F01-fundacao/plan.md), [contrato](docs/features/F01-fundacao/contract.md), [relatórios](docs/features/F01-fundacao/reports/) |
| F02 — Gestão de eventos | [docs/features/F02-eventos/](docs/features/F02-eventos/) — [spec](docs/features/F02-eventos/spec.md), [plano](docs/features/F02-eventos/plan.md), [contrato](docs/features/F02-eventos/contract.md), [relatórios](docs/features/F02-eventos/reports/) |
| F03 — Vendas, gateway e vitrine | [docs/features/F03-vendas/](docs/features/F03-vendas/) — [spec](docs/features/F03-vendas/spec.md), [plano](docs/features/F03-vendas/plan.md), [contrato](docs/features/F03-vendas/contract.md), [relatórios](docs/features/F03-vendas/reports/) |
| F04 — API de parceiros | [docs/features/F04-api-parceiros/](docs/features/F04-api-parceiros/) — [spec](docs/features/F04-api-parceiros/spec.md), [plano](docs/features/F04-api-parceiros/plan.md), [contrato](docs/features/F04-api-parceiros/contract.md), [relatórios](docs/features/F04-api-parceiros/reports/) |
| F05 — Check-in & painel | [docs/features/F05-checkin-painel/](docs/features/F05-checkin-painel/) — [spec](docs/features/F05-checkin-painel/spec.md), [plano](docs/features/F05-checkin-painel/plan.md), [contrato](docs/features/F05-checkin-painel/contract.md), [relatórios](docs/features/F05-checkin-painel/reports/) |
| F06 — Cancelamento | [docs/features/F06-cancelamento/](docs/features/F06-cancelamento/) — [spec](docs/features/F06-cancelamento/spec.md), [plano](docs/features/F06-cancelamento/plan.md), [contrato](docs/features/F06-cancelamento/contract.md), [relatórios](docs/features/F06-cancelamento/reports/) |
| Integração final (fluxo do avaliador na `main`) | [docs/integration/](docs/integration/) |
| Código | `app/src/<feature>/`, testes em `app/test/`, scripts em `scripts/` |

### PRs

| Wave | Feature | PR |
|---|---|---|
| 1 | F01 | https://github.com/danvignati1/catraca_fullcycle/pull/1 |
| 2 | F02 | https://github.com/danvignati1/catraca_fullcycle/pull/2 |
| 3 | F03 | https://github.com/danvignati1/catraca_fullcycle/pull/3 |
| **4 (paralela)** | F04 | https://github.com/danvignati1/catraca_fullcycle/pull/6 |
| **4 (paralela)** | F05 | https://github.com/danvignati1/catraca_fullcycle/pull/4 |
| **4 (paralela)** | F06 | https://github.com/danvignati1/catraca_fullcycle/pull/5 |

Wave 4: três agentes implementaram F04, F05 e F06 ao mesmo tempo, cada um na sua worktree e branch. O primeiro commit de cada PR é anterior ao último commit dos outros dois (veja a aba Commits de cada PR):

| PR | Branch | Primeiro commit (UTC) | Último commit (UTC) |
|---|---|---|---|
| [#6](https://github.com/danvignati1/catraca_fullcycle/pull/6) | `feat/F04-api-parceiros` | 2026-12-01 12:40:31 | 2026-12-01 12:48:34 |
| [#4](https://github.com/danvignati1/catraca_fullcycle/pull/4) | `feat/F05-checkin-painel` | 2026-12-01 12:40:43 | 2026-12-01 12:46:42 |
| [#5](https://github.com/danvignati1/catraca_fullcycle/pull/5) | `feat/F06-cancelamento` | 2026-12-01 12:41:07 | 2026-12-01 12:47:25 |

Os PRs foram integrados com merge commit. F06 e F04 tiveram conflito em `app/src/routes.ts` e `docs/state.json`, resolvido na própria branch, com os gates verdes antes do merge.

## Decisões

**Stack — Node 22 + TypeScript + Express + EJS + PostgreSQL 16, tudo em Docker Compose.** A máquina do avaliador só tem Node e Docker: um runtime Node não pede nada além disso, e o resto fica em containers. As páginas são montadas no servidor com formulários HTML puros (sem SPA nem build de front), então qualquer critério da interface pode ser verificado com `curl` e testado com supertest. O Postgres dá transações e locks de linha para R07. Os testes (Vitest + supertest) rodam contra um Postgres real em container.

**R07 sob concorrência — lock de linha no evento.** A compra (`app/src/sales/purchaseService.ts`) roda numa transação: `SELECT … FROM events WHERE id=$1 FOR UPDATE` → confere o status → conta os ingressos `pending + confirmed` → insere o ingresso só se houver vaga. O lock serializa as compras do mesmo evento (eventos diferentes não se bloqueiam), então contar e inserir acontecem de forma atômica e as vagas ocupadas nunca passam da lotação. Editar a lotação (R03) e cancelar (R11) pegam o mesmo lock. **Prova:** `concurrency.test.ts` (5 rodadas × 30 compras simultâneas, lotação 5 → exatamente 5 ok e 25 `sold_out`, mais 30 POSTs web simultâneos) e `partner.concurrency.test.ts` (30 requisições HTTP reais × 2 rodadas) rodam em todo `npm run gates`. O teste foi validado ao contrário: sem o `FOR UPDATE` ele falha (11 vendas numa lotação de 5). No ambiente real, `npm run burst` e o fluxo do avaliador repetiram a rajada do passo 15 em vários eventos novos, sempre com `5 202` / `25 409`.

**Resposta assíncrona do gateway — tentativa persistida + worker.** A compra grava, na mesma transação do ingresso `pending`, uma linha em `payment_attempts` com o resultado decidido pelo gateway simulado (final do cartão) e o horário da resposta (`due_at = agora + atraso`). A requisição responde na hora (202 / redirect). Um container `worker` separado (`app/src/worker.ts`) consulta a cada 250 ms as tentativas vencidas (`FOR UPDATE SKIP LOCKED`, uma transação por tentativa) e aplica `UPDATE tickets SET status=… WHERE id=… AND status='pending'`. Como fica no banco, sobrevive a restart. O `AND status='pending'` garante R11: uma resposta que chega depois do cancelamento não muda `cancelled`/`refunded`. O cancelamento é síncrono e transacional (evento `cancelled`, `confirmed→refunded`, `pending→cancelled`). Os atrasos seguem o brief no modo padrão; `GATEWAY_TIME_SCALE` só os encurta nos testes.

**Avaliação isolada do implementador.** Cada feature foi implementada por um subagente (Claude Code, Opus 5.5) numa worktree própria e avaliada por **outro subagente, de contexto vazio e de outro modelo** (Claude Code, Sonnet 5.5). O avaliador recebeu só o ID da feature, o commit e o protocolo ([docs/EVALUATION.md](docs/EVALUATION.md)), sem nada da conversa do implementador. Ele faz um clone limpo do commit numa pasta nova, sobe o ambiente em porta e projeto Compose próprios, executa cada item do `contract.md` com evidência (comando, status HTTP, JSON/HTML) e escreve um relatório novo com timestamp. O orquestrador só commita o relatório, sem editar (um commit por relatório; `scripts/check-docs.mjs`, rodado nos gates, falha se algum relatório aparecer em mais de um commit). Por fim, o fluxo completo do avaliador foi rodado a partir de um clone limpo da `main` ([docs/integration/](docs/integration/)).
