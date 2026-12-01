# Spec F02 — Gestão de eventos (organizador)

PRD: AC-F02-1..6; XF-01 (consumidora de F01); provedora de XF-04, XF-05, XF-07, XF-09. Regras: R01, R02, R03, R04, R13. Base: [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Rotas (`app/src/events/router.ts`, montado em `/org` com `requireRole('organizer')`)

| Método/rota | Comportamento |
|---|---|
| `GET /org/events` | Tabela dos eventos **do organizador logado** (nome, data, status em pt: rascunho/publicado/cancelado, link "Gerenciar" → `/org/events/:id`) + link "Novo evento". |
| `GET /org/events/new` | Formulário: `name`, `startsAt` (`datetime-local`), `venue`, `capacity` (number), `price` (texto, reais). |
| `POST /org/events/new` | Valida (abaixo). OK → cria `draft` e `302 /org/events/:id` com flash `Evento criado`. Erro → 422, formulário re-renderizado com mensagens e valores. |
| `GET /org/events/:id` | **Página de gestão (R04)** — via `loadOwnedEvent`. Mostra nome, data, local, lotação, preço, status; formulário de edição (se status ≠ `cancelled`); botão "Publicar" (se `draft`); depois as seções registradas (`registerManagementSection`). |
| `POST /org/events/:id` | Edição dos mesmos campos (R01, R03). OK → `302` para a página com flash `Evento atualizado`; erro → 422 re-renderizando a página de gestão com mensagem. Evento `cancelled` → 409 `Evento cancelado não pode ser editado` (defesa; F06 testa). |
| `POST /org/events/:id/publish` | `draft → published` (`published_at = now()`), flash `Evento publicado`. Status ≠ `draft` → 409 com mensagem, sem alterar. |

## Guarda de dono (R13)
`loadOwnedEvent` (middleware em `:id`): `SELECT * FROM events WHERE id=$1 AND organizer_id=$2`. Não encontrado (inexistente **ou** de outro organizador) → 404 `Página não encontrada`, sem nenhum dado do evento. Todas as rotas `/org/events/:id/*` de qualquer feature usam este middleware (exportado de `app/src/events/guard.ts`).

## Validação (`app/src/events/validation.ts`) — R01
- `name`, `venue`: obrigatórios (trim, ≤ 200).
- `startsAt`: obrigatório, `parseLocalDateTime` (America/Sao_Paulo); deve ser **> now()** na criação e na edição → senão `A data de início precisa estar no futuro`.
- `capacity`: inteiro ≥ 1 (`/^\d+$/`) → senão `Lotação deve ser um inteiro maior ou igual a 1`.
- `price`: `parsePriceToCents` aceita `100`, `100,00`, `100.00`, `1.234,56`; > 0 → senão `Preço deve ser maior que zero`.

## Lotação na edição (R03)
`eventService.update` em transação: `SELECT … FOR UPDATE` no evento → `occupiedSeats(eventId, client)` = `count(*) FROM tickets WHERE event_id=$1 AND status IN ('pending','confirmed')` → se nova lotação < ocupadas → erro `A lotação não pode ser menor que as vagas ocupadas (N)`. Preço novo só altera `events.price_cents`; ingressos guardam o próprio `price_cents` (F03), então compras antigas não mudam.

## Slots da página de gestão
`app/src/events/managementRegistry.ts`:
```ts
export type ManagementSection = { key: string; order: number;
  load(event: EventRow, req: Request): Promise<Record<string, unknown>>; view: string /* caminho EJS */ };
export function registerManagementSection(s: ManagementSection): void;
export function listSections(): ManagementSection[];
```
A página de gestão chama `load` de cada seção e inclui a view com os dados. F05 registra "painel" (order 10) e "checkin" (20); F06 registra "cancelamento" (30). Registro feito no módulo da feature e importado em `routes.ts`. Mensagens de resultado das seções (ex.: check-in) passam por flash ou por `res.locals.sectionMessages[key]`; para POSTs que re-renderizam, a página exporta `renderManagementPage(req, res, event, extra)`.

## Serviço (`app/src/events/service.ts`)
`create(orgId, input)`, `update(orgId, eventId, input)`, `publish(orgId, eventId)`, `listByOrganizer(orgId)`, `getOwned(orgId, id)`, `occupiedSeats(eventId, client?)`, `lockEvent(client, eventId)` (`SELECT … FOR UPDATE`, reutilizado por F03/F06).

## Testes (`app/test/events.test.ts`)
Criar válido (nasce draft), campos inválidos, data passada (criação e edição), publicar, republicar → 409, lista só do dono, 404 para outro organizador em GET/POST/publish, redução de lotação abaixo de ocupadas (tickets inseridos direto no banco) rejeitada, aumento aceito.
