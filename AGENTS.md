# AGENTS.md — porta de entrada dos agentes

Catraca: venda de ingressos para pequenos eventos. Leia isto antes de qualquer tarefa.

## Comandos

| Ação | Comando | Observação |
|---|---|---|
| Subir tudo (db + app + worker, migrations e seed) | `npm run up` | Só precisa de Docker e Node no host. Produto em `http://localhost:3000` |
| Derrubar tudo | `npm run down` | Mantém o volume do banco (seed é idempotente) |
| Derrubar e apagar dados | `npm run reset` | |
| Gates (typecheck + testes + checagem de docs) | `npm run gates` | Roda em containers isolados (`catraca-gates`); precisa passar antes de qualquer PR |
| Rajada de concorrência (passo 15 do brief) | `npm run burst -- <eventId> [n]` | Disponível a partir de F04 |
| Fluxo do avaliador automatizado | `npm run flow` | Disponível na integração final |

Instâncias paralelas (worktrees): `CATRACA_PORT=3101 COMPOSE_PROJECT_NAME=catraca-f04 npm run up` (e o mesmo prefixo no `down`).

Credenciais da seed (senha `catraca123`): `org.a@catraca.dev` (organizador A), `org.b@catraca.dev` (organizador B), `participante@catraca.dev` (participante). Chave de parceiro: `catraca-partner-key`.

## Regras do projeto

1. **Fonte de verdade**: [docs/PRD.md](docs/PRD.md) (regras R01–R13, critérios AC/XF/INT) e [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Implemente só o que a spec da sua feature pede; dúvida de regra → PRD.
2. **Uma feature por branch** `feat/Fxx-<nome>`, integrada à `main` por PR (merge commit, sem squash). Wave 4 (F04, F05, F06) roda em paralelo em worktrees.
3. **Quem implementa não avalia.** A avaliação é feita por agente de contexto novo seguindo [docs/EVALUATION.md](docs/EVALUATION.md) contra o `contract.md` da feature.
4. **Relatórios são imutáveis**: cada avaliação cria `docs/features/Fxx-*/reports/eval-<AAAAMMDD-HHMM>.md`, commitado uma única vez. Reprovou → corrige → novo relatório.
5. **Estado**: atualize [docs/state.json](docs/state.json) (status + `latestReport`) depois de cada avaliação.
6. `npm run gates` verde antes de abrir PR. Testes novos para todo critério da feature.
7. Mensagens exigidas pelo brief são literais (ver ARCHITECTURE.md › Convenções). Não traduza nem reformule.
8. Modo padrão = gateway simulado com os tempos reais do brief. `GATEWAY_TIME_SCALE` só em testes.
9. Não exponha porta do banco no host; não exija `.env` nem chaves reais.
10. Commits em Conventional Commits com o ID da feature no escopo: `feat(F03): …`.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Brief → PRD (features, provides/consumes, grafo, waves, critérios, fora de escopo) | [docs/PRD.md](docs/PRD.md) |
| Arquitetura e convenções | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Plano de ação do projeto | [docs/PLANO.md](docs/PLANO.md) |
| Protocolo do avaliador + modelo de relatório | [docs/EVALUATION.md](docs/EVALUATION.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| Feature F01 — Fundação & harness | [docs/features/F01-fundacao/](docs/features/F01-fundacao/) |
| Feature F02 — Gestão de eventos | [docs/features/F02-eventos/](docs/features/F02-eventos/) |
| Feature F03 — Vendas, gateway e vitrine | [docs/features/F03-vendas/](docs/features/F03-vendas/) |
| Feature F04 — API de parceiros | [docs/features/F04-api-parceiros/](docs/features/F04-api-parceiros/) |
| Feature F05 — Check-in & painel | [docs/features/F05-checkin-painel/](docs/features/F05-checkin-painel/) |
| Feature F06 — Cancelamento | [docs/features/F06-cancelamento/](docs/features/F06-cancelamento/) |
| Integração final (fluxo do avaliador na `main`) | [docs/integration/](docs/integration/) |
| Código | `app/src/<feature>/`, testes em `app/test/` |
| Scripts de ambiente | `scripts/` |

Cada pasta de feature tem `spec.md`, `plan.md`, `contract.md` e `reports/`.
