# Plano de ação — Catraca MVP

Objetivo: passar no **Fluxo do avaliador (passos 1–18)** a partir de um clone limpo da `main`. Todo o resto (PRD, specs, relatórios) serve a isso e precisa ser rastreável.

## 1. Decisões técnicas (fixadas antes do PRD)

| Tema | Decisão | Por quê |
|---|---|---|
| Runtime | Node 22 + TypeScript, Express, páginas server-side (EJS) | Avaliador só tem Node/Docker; SSR com formulários = zero build de front, fácil de testar com HTTP puro |
| Banco | PostgreSQL 16 em container | Transações + `SELECT … FOR UPDATE` para R07 |
| Orquestração | `docker compose` (db + app + worker) | Um comando sobe/derruba tudo |
| Endereços | `$WEB = $API = http://localhost:3000` (porta configurável por `CATRACA_PORT`) | Worktrees paralelas sobem em portas distintas |
| Auth | Sessão em cookie (express-session + store no Postgres), senha bcrypt, papéis `participant`/`organizer` | Simples, sem JWT |
| Parceiro | `X-Api-Key` comparada à `PARTNER_API_KEY` (default documentado no README) | Contrato fixo do brief |
| IDs | `evt_xxxx`, `tkt_xxxx` (nanoid); código do ingresso 8 chars `[A-Z0-9]` com UNIQUE | Formato do brief |
| Testes | Vitest + supertest contra Postgres real (compose de teste) | Gates rodam testes automatizados |

### R07 — lotação sob concorrência
Compra em **uma transação**: `SELECT … FROM events WHERE id=$1 FOR UPDATE` → valida status → conta `pending+confirmed` → se `< capacity` insere ticket `pending`, senão `sold_out`. O lock de linha serializa compras do mesmo evento; eventos diferentes não se bloqueiam. Edição de lotação (R03) e cancelamento (R11) pegam o mesmo lock.
**Prova:** teste automatizado nos gates com 30 compras paralelas × 5 rodadas em eventos novos (exatamente 5×202 / 25×409) + `scripts/burst.sh` que reproduz o passo 15.

### Gateway assíncrono
- Compra grava `payment_attempts(ticket_id, outcome, due_at)`; o gateway simulado decide `outcome` e `delay` pelo final do cartão (tabela do brief). Resposta `202` imediata.
- **Worker** (processo separado no compose) faz polling a cada 250 ms: pega tentativas vencidas (`FOR UPDATE SKIP LOCKED`), aplica `UPDATE tickets SET status=… WHERE id=… AND status='pending'`. O `AND status='pending'` garante R11 (resposta tardia não muda cancelado/estornado).
- Persistido no banco → sobrevive a restart.
- `GATEWAY_TIME_SCALE` (default `1`) encurta atrasos só em testes. Modo padrão segue o brief.

### R11 — cancelamento
Mesma transação, com lock do evento: `status='cancelled'`, `confirmed→refunded`, `pending→cancelled`. Síncrono, bem abaixo de 10 s.

### Preço vigente (R03/R12)
`tickets.price_cents` copiado do evento no momento da compra; receita = soma dos confirmados.

## 2. Features e waves (rascunho do PRD)

| ID | Feature | Provê | Consome |
|---|---|---|---|
| F01 | Fundação & harness | compose, schema/migrations, seed, auth/sessão/papéis, layout, gates, AGENTS.md | — |
| F02 | Gestão de eventos (organizador) | CRUD/publicação, página de gestão `/org/events/:id` com slots, guarda de dono (R13), `eventService` | F01 |
| F03 | Vendas & gateway | `purchaseService` (R05–R08, lock R07), gateway simulado + worker, vitrine, compra web, "Meus ingressos" (R09) | F01, F02 |
| F04 | API de parceiros | 3 rotas do contrato fixo, `X-Api-Key` | F01, F02, F03 |
| F05 | Check-in & painel | R10 (ordem das mensagens), R12 (painel) na página de gestão | F02, F03 |
| F06 | Cancelamento | R11 (cancelar, estornar/cancelar ingressos, bloqueio de edição) | F02, F03 |

```
F01 ─► F02 ─► F03 ─┬─► F04
                   ├─► F05
                   └─► F06
```

- **Wave 1:** F01 · **Wave 2:** F02 · **Wave 3:** F03 · **Wave 4 (paralela):** F04, F05, F06 — três branches/worktrees simultâneas, três PRs. Conflito esperado na página de gestão (F05/F06) → mitigado com slots/partials definidos por F02.

## 3. Estrutura de artefatos

```
AGENTS.md                      # porta de entrada (comandos, regras, mapa)
CLAUDE.md                      # → aponta para AGENTS.md
README.md
docs/PRD.md                    # features, provides/consumes, grafo, waves, critérios (AC-Fxx-n e XF-n), fora de escopo
docs/features/F0X-<nome>/spec.md | plan.md | contract.md | reports/eval-<timestamp>.md
docs/state.json                # status + último relatório por feature
scripts/up.sh down.sh gates.sh burst.sh evaluator-flow.sh
```
Comandos: `npm run up` / `npm run down` / `npm run gates` (wrappers dos scripts; sem `npm install` na raiz).

## 4. Processo (agentes)

1. **Orquestrador (esta sessão):** escreve PRD + specs/planos/contratos de todas as features antes de codar (contratos conectados: cada `XF-n` mapeado em ≥1 contrato).
2. **Implementador:** subagente por feature; em W4, três subagentes em worktrees isoladas **ao mesmo tempo**, cada um com commits na sua branch → push → PR. Primeiro commit de cada PR antes do último dos outros.
3. **Avaliador:** subagente novo (contexto vazio, só recebe caminho do contrato + commit), sobe o ambiente em porta própria, executa cada item, escreve `reports/eval-<ts>.md` (data, commit, ferramenta, modelo, veredito+evidência). Relatório commitado uma vez e nunca editado; reprovação → correção → novo relatório.
4. `docs/state.json` atualizado após cada avaliação.
5. **Fechamento:** clone limpo da `main` → `scripts/evaluator-flow.sh` (passos 2–17 automatizados via HTTP) + rajada do passo 15 repetida N vezes → ajusta → README final.

## 5. Riscos

| Risco | Mitigação |
|---|---|
| Acesso de escrita ao GitHub (gh logado com conta que só tem READ em `danvignati1/catraca_fullcycle`) | **Bloqueante**: precisa ajustar antes da W1 (push/PRs) |
| Cartões lentos (30–40 s) tornam testes demorados | `GATEWAY_TIME_SCALE` nos testes; fluxo final roda no tempo real |
| Portas em conflito entre worktrees | `CATRACA_PORT` + `COMPOSE_PROJECT_NAME` por worktree |
| Regressão cruzada na W4 | Fluxo do avaliador automatizado rodado na `main` depois do último merge |
| Relatório alterado após commit | Nome com timestamp, nunca editar; checagem `git log` em gate |
