# PRD — Catraca (MVP)

Venda de ingressos para pequenos eventos. Fonte: brief da fundadora (regras **R01–R13**). Decisões técnicas transversais em [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Personas

| Persona | Acesso |
|---|---|
| Visitante | Sem login. Vê a vitrine e a página pública de cada evento. |
| Participante | Cria conta (nome, e-mail, senha), entra, sai, compra 1 ingresso por compra, vê "Meus ingressos". |
| Organizador | Conta vem da seed. Cria e opera só os próprios eventos na área `/org`. |
| Parceiro | Sistema externo. API `/api/partner/*` autenticada por `X-Api-Key`. |

## 2. Glossário de status do ingresso

| Rótulo (UI) | Valor (API/banco) | Quando |
|---|---|---|
| pendente | `pending` | compra criada, aguardando gateway |
| confirmado | `confirmed` | gateway aprovou |
| recusado | `declined` | gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

Check-in não é status: campo `checkedIn` (banco: `checked_in_at`).

Status do evento: `draft` (rascunho) → `published` (publicado) → `cancelled` (cancelado, terminal).

## 3. Features

| ID | Feature | Wave | Depende de |
|---|---|---|---|
| F01 | Fundação & harness | 1 | — |
| F02 | Gestão de eventos (organizador) | 2 | F01 |
| F03 | Vendas, gateway simulado e vitrine | 3 | F01, F02 |
| F04 | API de parceiros | 4 | F01, F02, F03 |
| F05 | Check-in & painel | 4 | F02, F03 |
| F06 | Cancelamento de evento | 4 | F02, F03 |

### 3.1 Provides / Consumes

**F01 — Fundação & harness**
- Provê: `docker-compose.yml` (db, app, worker); `npm run up|down|gates`; schema completo do banco (users, events, tickets, payment_attempts, session) via migrations; seed idempotente (2 organizadores, 1 participante); `createApp()` Express com sessão, layout EJS, flash; cadastro/login/logout; middlewares `requireAuth`, `requireRole(role)`; `res.locals.currentUser`; helpers `newId(prefix)`, `formatBRL`, `formatDateTime`; harness de testes (Vitest + Postgres de teste, `resetDb()`, `login(agent, user)`); `AGENTS.md`.
- Consome: —

**F02 — Gestão de eventos**
- Provê: rotas `/org/events` (lista), `/org/events/new`, `/org/events/:id` (página de gestão, R04), editar, publicar; `eventService` (`create`, `update`, `publish`, `getOwnedOr404(orgId, id)`, `listByOrganizer`, `occupiedSeats(eventId, client)`); guarda de dono `loadOwnedEvent` (R13); registro de seções da página de gestão `registerManagementSection()` (slot usado por F05/F06); validação de evento (R01, R03).
- Consome de F01: schema `events`/`tickets`, `requireRole('organizer')`, layout, sessão, seed dos organizadores, harness de testes.

**F03 — Vendas, gateway e vitrine**
- Provê: `purchaseService.purchase({eventId, buyerEmail, userId?, cardNumber, channel})` → `{ok, ticket}` | `{error: 'invalid_request'|'event_not_available'|'sold_out'}` com lock de lotação (R05–R07); `availability(eventId)` / `availableSeats` (R05); `listOnSale()` (R02); gateway simulado (`decide(cardNumber, scale)`); worker que aplica respostas só a ingressos `pending` (R08, base de R11); vitrine `/`, página pública `/events/:id`, compra web, "Meus ingressos" `/my/tickets` (R09); `ticketService.getById`, `STATUS_LABELS`.
- Consome de F01: schema, auth participante, worker no compose, harness. De F02: eventos publicados, `occupiedSeats`, preço/lotação vigentes.

**F04 — API de parceiros**
- Provê: `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id` com contrato fixo do brief; middleware `partnerAuth` (`X-Api-Key`).
- Consome de F01: `PARTNER_API_KEY` com default do harness. De F02: eventos publicados. De F03: `listOnSale`, `availableSeats`, `purchaseService`, `ticketService`.

**F05 — Check-in & painel**
- Provê: seção "Check-in" (`POST /org/events/:id/checkin`, mensagens de R10) e seção "Painel" (R12) na página de gestão; `panelService.stats(eventId)`; `checkinService.checkIn(eventId, code)`.
- Consome de F02: página de gestão + `registerManagementSection` + guarda de dono. De F03: ingressos com status, `price_cents` gravado na compra, `availableSeats`.

**F06 — Cancelamento**
- Provê: `POST /org/events/:id/cancel`; `cancelService.cancel(orgId, eventId)` (transação: evento `cancelled`, `confirmed→refunded`, `pending→cancelled`); bloqueio de editar/republicar evento cancelado; seção "Cancelar evento" na página de gestão.
- Consome de F02: página de gestão, `eventService`, guarda de dono, lock do evento. De F03: worker que só altera `pending`, `listOnSale`/`purchaseService` respeitando `cancelled`.

### 3.2 Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F01 --> F04
  F02 --> F03
  F02 --> F04
  F02 --> F05
  F02 --> F06
  F03 --> F04
  F03 --> F05
  F03 --> F06
```

Arestas (consumidor ← provedor) e critério cross-feature que a cobre:

| Aresta | Critério |
|---|---|
| F01 → F02 | XF-01 |
| F01 → F03 | XF-02 |
| F01 → F04 | XF-03 |
| F02 → F03 | XF-04 |
| F02 → F04 | XF-05 |
| F03 → F04 | XF-06 |
| F02 → F05 | XF-07 |
| F03 → F05 | XF-08 |
| F02 → F06 | XF-09 |
| F03 → F06 | XF-10 |

### 3.3 Waves

| Wave | Features | Execução |
|---|---|---|
| 1 | F01 | sequencial |
| 2 | F02 | sequencial |
| 3 | F03 | sequencial |
| 4 | F04, F05, F06 | **paralela**: 3 branches em worktrees, 3 PRs simultâneos |

F04, F05 e F06 não dependem entre si: cada uma consome só F01–F03. As interações entre elas (compra pela API contando no painel e no cancelamento; check-in de evento cancelado) são verificadas pelos critérios **INT-n** (seção 5) na `main` após o merge da wave 4.

## 4. Critérios de aceite

Formato: `AC-Fxx-n` (da feature) e `XF-n` (cross-feature). Cada critério cita as regras que verifica.

### F01 — Fundação & harness
- **AC-F01-1** — Em um clone limpo, `npm run up` (só Docker + Node no host) sobe banco, app e worker; `http://localhost:3000/` responde 200 e as contas da seed entram, sem nenhum outro passo.
- **AC-F01-2** — `npm run down` encerra tudo que a subida iniciou: `docker ps` não lista containers do projeto e a porta 3000 não responde. `npm run up` de novo sobe sem erro e a seed roda de novo sem erro (idempotente).
- **AC-F01-3** — `npm run gates` roda typecheck e testes automatizados (Vitest contra Postgres de teste) e sai com código 0.
- **AC-F01-4** — Visitante cria conta de participante com nome, e-mail e senha em `/signup`; e-mail duplicado ou mal formado é rejeitado com mensagem; login com senha errada é rejeitado; login correto cria sessão; `POST /logout` encerra a sessão.
- **AC-F01-5** — A seed cria organizador A, organizador B (papel `organizer`) e um participante (papel `participant`) com as credenciais do README; rodar a seed duas vezes não gera erro nem duplica usuários. Não existe rota de cadastro de organizador.
- **AC-F01-6** — `AGENTS.md` na raiz contém os comandos de subir, derrubar e gates, as regras do projeto e o mapa dos artefatos; `CLAUDE.md` aponta para `AGENTS.md`.
- **AC-F01-7** — `requireRole('organizer')` bloqueia visitante (redireciona para `/login`) e participante (403) — base de R13.

### F02 — Gestão de eventos
- **AC-F02-1** (R01) — Organizador cria evento com nome, data/hora de início, local, lotação (inteiro ≥ 1) e preço em reais (> 0). Campo faltando, lotação < 1 ou não inteira, preço ≤ 0 são rejeitados com mensagem e nada é gravado.
- **AC-F02-2** (R01) — Data de início no passado (ex.: ontem) é rejeitada na criação e na edição.
- **AC-F02-3** (R02) — Todo evento nasce `draft` (rascunho); o botão "Publicar" muda para `published`. Evento publicado não volta a rascunho.
- **AC-F02-4** (R03, R05) — Editar a lotação para valor menor que as vagas ocupadas (ingressos `pending` + `confirmed`) é rejeitado com mensagem; aumentar (ou manter ≥ ocupadas) é aceito.
- **AC-F02-5** (R04) — Cada evento tem página de gestão com URL própria `/org/events/:id` contendo dados do evento, formulário de edição e botão de publicar (quando rascunho).
- **AC-F02-6** (R13) — `/org/events` lista só os eventos do organizador logado; `/org/events/:id` de evento de outro organizador responde 404 sem nenhum dado do evento (nome, números, ingressos), assim como os POSTs de editar/publicar.

### F03 — Vendas, gateway e vitrine
- **AC-F03-1** (R02) — A vitrine `/` (visitante ou logado) lista só eventos `published`; `draft` e `cancelled` não aparecem, e a página `/events/:id` deles responde 404.
- **AC-F03-2** (R06, R08, R09) — Participante logado compra pela vitrine com cartão `4000000000000001`: a resposta vem sem esperar o gateway; em "Meus ingressos" o ingresso aparece com nome do evento, status `pendente` e código; em até 5 s (recarregando) aparece `confirmado`.
- **AC-F03-3** (R05, R06, R08) — Compra pendente ocupa vaga (vagas disponíveis = lotação − pendentes − confirmados); quando o gateway recusa (`…0002`), o ingresso fica `recusado` e a vaga é liberada.
- **AC-F03-4** (R07) — Com 0 vagas disponíveis, a página do evento exibe `Ingressos esgotados` no lugar do formulário de compra, e uma tentativa de compra (POST) responde com `Ingressos esgotados` sem criar ingresso.
- **AC-F03-5** (R07) — Teste automatizado: 30 chamadas simultâneas a `purchaseService.purchase` num evento de lotação 5 resultam em exatamente 5 sucessos e 25 `sold_out`, em 5 rodadas com eventos novos; ocupadas nunca passam da lotação.
- **AC-F03-6** — Gateway simulado: final `0001` aprova em 2–5 s; `0002` recusa em 2–5 s; `0003` aprova em 30–40 s; `0004` recusa em 30–40 s; outro final recusa em 2–5 s. Cartão sem exatamente 16 dígitos é rejeitado antes de criar ingresso. O modo padrão não exige nenhuma chave de pagamento.
- **AC-F03-7** (R08, R11) — O worker só aplica resposta do gateway a ingresso `pending`: ingresso em outro status (ex.: `cancelled`, `refunded`) não muda quando a resposta chega.
- **AC-F03-8** (R03, R09) — Cada ingresso grava o preço vigente no momento da compra e um código único de 8 caracteres; "Meus ingressos" mostra só os ingressos do participante logado; visitante é redirecionado para `/login` ao tentar comprar ou abrir "Meus ingressos".

### F04 — API de parceiros
- **AC-F04-1** (R02, R05) — `GET /api/partner/events` responde 200 com array de `{id, name, startsAt, priceCents, availableSeats}` só de eventos publicados e não cancelados; `availableSeats` = lotação − pendentes − confirmados.
- **AC-F04-2** (R06) — `POST /api/partner/events/:id/purchases` com `{buyerEmail, cardNumber}` válido responde 202 com `{ticketId, code, status:"pending"}` sem esperar o gateway.
- **AC-F04-3** (R07) — Erros da compra, nesta ordem: corpo inválido (campo faltando, e-mail mal formado, cartão sem 16 dígitos) → 422 `{"error":"invalid_request"}`; evento inexistente/rascunho/cancelado → 404 `{"error":"event_not_available"}`; sem vaga → 409 `{"error":"sold_out"}`.
- **AC-F04-4** — `GET /api/partner/tickets/:id` responde 200 com `{ticketId, code, eventId, status, checkedIn}` para ingresso de qualquer canal; inexistente → 404 `{"error":"ticket_not_found"}`.
- **AC-F04-5** — Nas três rotas, sem `X-Api-Key` ou com chave inválida → 401 `{"error":"unauthorized"}` (antes de qualquer outra validação).
- **AC-F04-6** (R07) — Em duas rodadas, cada uma num evento novo com lotação 5, 30 POSTs simultâneos via HTTP resultam em exatamente 5 × 202 e 25 × 409.

### F05 — Check-in & painel
- **AC-F05-1** (R10) — No check-in da página de gestão, a primeira condição verdadeira define a mensagem: código inexistente ou de outro evento → `Ingresso inválido para este evento`; evento cancelado → `Evento cancelado`; ingresso não `confirmed` → `Ingresso não confirmado`; já com check-in → `Ingresso já utilizado`; senão → `Entrada liberada` (e marca o check-in).
- **AC-F05-2** (R12, R05) — O painel mostra Confirmados (inclui com check-in), Pendentes, Check-ins (confirmados com check-in), Vagas disponíveis (R05; 0 se cancelado), Receita (soma de `price_cents` dos confirmados, em `R$ x,yy`) e Estornados, batendo com o estado dos ingressos.
- **AC-F05-3** (R13) — Check-in e painel de evento de outro organizador não são acessíveis (404, sem dados).

### F06 — Cancelamento
- **AC-F06-1** (R11) — Organizador cancela evento publicado pela página de gestão; o evento passa a `cancelled` e sai da vitrine; cancelar rascunho ou evento já cancelado é rejeitado.
- **AC-F06-2** (R11) — No cancelamento, ingressos `confirmed` viram `refunded` e `pending` viram `cancelled` (em até 10 s; implementado na mesma transação).
- **AC-F06-3** (R11) — Evento cancelado não pode ser editado nem republicado: a página de gestão não exibe formulário de edição nem botão de publicar, e os POSTs de editar/publicar são rejeitados sem alterar o evento.
- **AC-F06-4** (R11, R05) — Após cancelar, compra pela vitrine é recusada e as vagas disponíveis do evento são 0.

### Cross-feature
- **XF-01** (F01→F02, R13) — Organizadores da seed (F01) entram e acessam `/org/events`; participante criado por `/signup` recebe 403 em `/org/events` e em `/org/events/:id`; visitante é redirecionado para `/login`.
- **XF-02** (F01→F03, R09) — Participante criado por `/signup` (F01) compra na vitrine e vê o ingresso em "Meus ingressos"; o participante da seed não vê esse ingresso.
- **XF-03** (F01→F04) — Com o ambiente subido por `npm run up`, sem nenhuma configuração extra, a chave de parceiro documentada no README autoriza as três rotas da API.
- **XF-04** (F02→F03, R02, R03, R07) — Evento criado pelo organizador (F02) não aparece na vitrine enquanto rascunho; publicado, aparece com o preço definido; após esgotar, aumentar a lotação na gestão faz a vitrine voltar a vender; mudar o preço vale só para compras posteriores (ingresso antigo mantém o preço antigo); com ingressos pendentes/confirmados vendidos pela vitrine, reduzir a lotação abaixo deles é rejeitado.
- **XF-05** (F02→F04, R02) — Evento rascunho criado na gestão não aparece em `GET /api/partner/events` e sua compra responde 404 `event_not_available`; publicado, aparece com `priceCents` = preço×100 e `availableSeats` = lotação.
- **XF-06** (F03→F04, R05, R07, R08) — Compras pela API e pela vitrine dividem as mesmas vagas: compra pela API reduz `availableSeats` e pode fazer a vitrine exibir `Ingressos esgotados`; compra pela vitrine reduz `availableSeats` da API; o resultado do gateway aparece em `GET /api/partner/tickets/:id`, inclusive para ingresso comprado na vitrine; recusa libera a vaga na API.
- **XF-07** (F02→F05, R04, R10, R13) — Check-in e painel aparecem na página de gestão do evento (F02); código de ingresso de evento de outro organizador resulta em `Ingresso inválido para este evento`.
- **XF-08** (F03→F05, R03, R10, R12) — Ingressos criados pelo `purchaseService` (F03) e confirmados pelo worker contam no painel; a receita soma o preço de cada compra mesmo após mudança de preço; check-in de ingresso confirmado na vitrine → `Entrada liberada`; de ingresso pendente → `Ingresso não confirmado`.
- **XF-09** (F02→F06, R04, R11) — O botão de cancelar fica na página de gestão (F02) e só para evento publicado; após cancelar, a guarda de dono continua valendo (outro organizador recebe 404) e o formulário de edição some.
- **XF-10** (F03→F06, R05, R08, R11) — Cancelar evento com ingresso confirmado e ingresso pendente com resposta lenta (cartão `…0003`) deixa `refunded` e `cancelled`; quando o worker processa a resposta tardia, o pendente continua `cancelled`; a vitrine deixa de listar o evento e `purchaseService` responde `event_not_available`.

## 5. Critérios de integração final (na `main`, após a wave 4)

Verificados pelo Fluxo do avaliador automatizado (`scripts/evaluator-flow.sh`) e registrados em `docs/integration/`:
- **INT-1** (R11, R04) — Compra pela API (F04) de evento cancelado (F06) → 404 `event_not_available`; evento cancelado some de `GET /api/partner/events`.
- **INT-2** (R10, R12) — Ingressos comprados pela API (F04) contam no painel e passam no check-in (F05) como os da vitrine.
- **INT-3** (R10, R11) — Check-in (F05) em evento cancelado (F06) → `Evento cancelado`; painel mostra Estornados e Vagas 0.
- **INT-4** — Os passos 1–17 do Fluxo do avaliador do brief passam a partir de um clone limpo.

## 6. Rastreabilidade das regras

| Regra | Critérios |
|---|---|
| R01 | AC-F02-1, AC-F02-2 |
| R02 | AC-F02-3, AC-F03-1, AC-F04-1, XF-04, XF-05 |
| R03 | AC-F02-4, AC-F03-8, XF-04, XF-08 |
| R04 | AC-F02-5, XF-07, XF-09 |
| R05 | AC-F02-4, AC-F03-3, AC-F04-1, AC-F05-2, AC-F06-4, XF-06, XF-10 |
| R06 | AC-F03-2, AC-F03-3, AC-F04-2 |
| R07 | AC-F03-4, AC-F03-5, AC-F04-3, AC-F04-6, XF-04, XF-06 |
| R08 | AC-F03-2, AC-F03-3, AC-F03-7, XF-06, XF-10 |
| R09 | AC-F03-2, AC-F03-8, XF-02 |
| R10 | AC-F05-1, XF-07, XF-08, INT-3 |
| R11 | AC-F03-7, AC-F06-1..4, XF-09, XF-10, INT-1 |
| R12 | AC-F05-2, XF-08, INT-2 |
| R13 | AC-F01-7, AC-F02-6, AC-F05-3, XF-01, XF-07 |

## 7. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual (nenhum critério avalia design).
- Cadastro de organizador pelo produto (só seed).
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fuso horário configurável: tudo em `America/Sao_Paulo` (UTC−03:00).
- Recuperação de senha, edição de perfil, paginação, busca.
- Cancelamento de evento em rascunho (rascunho não vende; basta não publicar).
